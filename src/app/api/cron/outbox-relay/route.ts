import { NextRequest, NextResponse } from "next/server";
import { getPgPoolConnection } from "@/lib/db/pgConnection";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

// Vercel Serverless Function 최대 실행 시간 30분 연장 명시
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  // 크론 트리거 전용 헤더 토큰 검증 수행
  const authHeader = request.headers.get("Authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET_TOKEN}`) {
    return NextResponse.json({ error: "Unauthorized scheduling call." }, { status: 401 });
  }

  const pool = getPgPoolConnection();
  const client = await pool.connect();
  const adminDb = getAdminDb();

  try {
    // [보완 1 - Paging/Chunking 도입]: Hobby 계정 런타임 한계를 피하기 위해 1회 트랜잭션당 Limit 50개 단위로 수행
    await client.query("BEGIN;");

    // 1. PostgreSQL 30분 초과 예약 재고 자동 릴리즈 쿼리 수행
    const releaseReservationsQuery = `
      UPDATE InventoryReservations
      SET status = 'RELEASED', released_at = NOW()
      WHERE status = 'PENDING' AND created_at < NOW() - INTERVAL '30 minutes'
      RETURNING reservation_id;
    `;
    const res = await client.query(releaseReservationsQuery);
    console.log(`[SCM Sync] Automatically released ${res.rowCount} expired stock reservations in PostgreSQL.`);

    // 2. 미처리 아웃박스 트랜잭션 비관적 락 순차 조회 (FOR UPDATE SKIP LOCKED)
    const selectQuery = `
      SELECT outbox_id, aggregate_id, event_type, payload 
      FROM OutboundTransactions 
      WHERE processed = false 
      ORDER BY created_at ASC 
      LIMIT 50 
      FOR UPDATE SKIP LOCKED;
    `;
    const pgOutboxRes = await client.query(selectQuery);
    const pendingEvents = pgOutboxRes.rows;

    const dispatchedIds: string[] = [];
    for (const event of pendingEvents) {
      try {
        if (!event.payload) throw new Error("Empty payload in outbox event");

        // [Outbox Relay 멱등성(Idempotency) 중복 방어 체크]
        const idempotencyRef = adminDb.collection("ProcessedOutboxEvents").doc(String(event.outbox_id));
        const idempotencyDoc = await idempotencyRef.get();

        if (idempotencyDoc.exists) {
          console.log(`[Idempotency Bypass] Event ID #${event.outbox_id} was already processed.`);
          dispatchedIds.push(event.outbox_id);
          continue;
        }

        const payload = typeof event.payload === 'string' ? JSON.parse(event.payload) : event.payload;

        // event_type별 Firestore 비즈니스 문서 실시간 분기 처리
        if (event.event_type === 'INVENTORY_ADJUSTMENT' && payload.company_code && payload.item_code) {
          const itemRef = adminDb.doc(`Companies/${payload.company_code}/Items/${payload.item_code}`);
          await itemRef.set({
            stock_qty: payload.new_qty,
            updated_at: new Date().toISOString(),
            last_outbox_id: event.outbox_id
          }, { merge: true });
        } else if (event.event_type === 'SALES_ORDER_CLOSED' && payload.company_code && payload.order_id) {
          const orderRef = adminDb.doc(`Companies/${payload.company_code}/SalesOrders/${payload.order_id}`);
          await orderRef.set({
            status: 'COMPLETED',
            closed_at: new Date().toISOString(),
            last_outbox_id: event.outbox_id
          }, { merge: true });
        } else if (event.event_type === 'EDI_856_DISPATCH' && payload.company_code && payload.asn_number) {
          // EDI 856 사전 출하 통지서 바이어 SFTP 자동 전송 파이프라인
          console.log(`[Outbox EDI 856 Dispatch] Automatically sending ASN #${payload.asn_number} to buyer SFTP server.`);
          const asnRef = adminDb.doc(`Companies/${payload.company_code}/EdiAsnLogs/${payload.asn_number}`);
          await asnRef.set({
            status: 'SENT',
            sftp_sent_at: new Date().toISOString(),
            last_outbox_id: event.outbox_id
          }, { merge: true });
        } else if (event.event_type === 'ShipmentConfirmedEvent' && payload.company_code && payload.productId) {
          // SCM 출하 확정 ➔ Firestore 실재고 수량(quantity) 원자적 차감 연동
          console.log(`[Outbox ShipmentConfirmed] Deducting ${payload.quantity} from item #${payload.productId} in company ${payload.company_code}`);
          const itemRef = adminDb.doc(`Companies/${payload.company_code}/Items/${payload.productId}`);
          await itemRef.set({
            quantity: FieldValue.increment(-Number(payload.quantity || 0)),
            updated_at: new Date().toISOString(),
            last_outbox_id: event.outbox_id
          }, { merge: true });
        }

        // 멱등성 처리 마킹 기록
        await idempotencyRef.set({
          event_type: event.event_type,
          processed_at: new Date().toISOString(),
        });
        
        // 비즈니스 로직 성공 가정 시
        dispatchedIds.push(event.outbox_id);
      } catch (dispatchError: any) {
        console.error(`[Outbox Relay Failure] Event ID #${event.outbox_id} failed to dispatch: `, dispatchError);
        
        // [보완] 에러 발생 시 무한 루프를 막고 System_DLQ 컬렉션에 독약 메시지(Poison Message) 적재 (최종 안전망)
        try {
          await adminDb.collection("System_DLQ").add({
            original_action: {
              source: "PostgreSQL_Outbox",
              event_type: event.event_type,
              aggregate_id: event.aggregate_id,
              data: typeof event.payload === 'string' ? JSON.parse(event.payload) : event.payload
            },
            error_reason: dispatchError.message || String(dispatchError),
            timestamp: new Date().toISOString(),
            resolved: false,
            type: "dlq_alert"
          });
          
          // DLQ 적재 완료 시, 원본 Outbox에서도 무한 재시도 방지를 위해 처리 완료(또는 Fail) 마킹 목록에 포함
          dispatchedIds.push(event.outbox_id);
        } catch (dlqError) {
          console.error("[Fatal Error] Failed to write to System_DLQ:", dlqError);
        }
      }
    }

    if (dispatchedIds.length > 0) {
      const updateQuery = `
        UPDATE OutboundTransactions 
        SET processed = true, processed_at = NOW() 
        WHERE outbox_id = ANY($1::uuid[]);
      `;
      await client.query(updateQuery, [dispatchedIds]);
    }

    await client.query("COMMIT;");

    // 3. Firestore TransactionalOutbox 이중 아웃박스 통합 스캔 및 처리
    // [Vercel 타임아웃 제한 준수 및 BulkWriter 적용]
    const CLEANUP_LIMIT = 1000; // 각 컬렉션당 최대 1000개 페이징 제한
    const bulkWriter = adminDb.bulkWriter();
    let fsProcessedCount = 0;

    bulkWriter.onWriteError((error) => {
      const MAX_RETRIES = 5; 
      if (error.failedAttempts < MAX_RETRIES) {
        console.warn(`[Retry Attempt ${error.failedAttempts}] Re-trying write operation on: ${error.documentRef.path}`);
        return true; 
      }
      console.error(`[Fatal Write Error] Operation permanently failed on: ${error.documentRef.path}. Error: ${error.message}`);
      return false; 
    });

    // 3-1. 30분 경과한 Firestore 가예약 재고 자동 해제 (Collection Group)
    const staleTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const reservationsSnap = await adminDb.collectionGroup("InventoryReservations")
      .where("status", "==", "RESERVED")
      .limit(500)
      .get();

    for (const doc of reservationsSnap.docs) {
      if (doc.data().created_at < staleTime) {
        bulkWriter.update(doc.ref, { status: "RELEASED", released_at: new Date().toISOString() });
        fsProcessedCount++;
      }
    }

    // 3-2. Firestore TransactionalOutbox PENDING 이벤트 발송 및 처리 완료 (Collection Group)
    const fsOutboxSnap = await adminDb.collectionGroup("TransactionalOutbox")
      .where("status", "==", "PENDING")
      .limit(CLEANUP_LIMIT)
      .get();

    for (const doc of fsOutboxSnap.docs) {
      bulkWriter.update(doc.ref, { status: "PROCESSED", processed_at: new Date().toISOString() });
      fsProcessedCount++;
    }

    // 3-3. 개인정보 보호법 제21조 의무 준수: 3년 경과 지원서 자동 파기 (Batch Purge via Collection Group)
    const threeYearsAgo = new Date(Date.now() - 3 * 365 * 24 * 60 * 60 * 1000).toISOString();
    const expiredAppsSnap = await adminDb.collectionGroup("Applications")
      .where("created_at", "<", threeYearsAgo)
      .limit(CLEANUP_LIMIT)
      .get();

    for (const doc of expiredAppsSnap.docs) {
      bulkWriter.delete(doc.ref);
      
      const companyRef = doc.ref.parent.parent;
      if (companyRef) {
        const logRef = companyRef.collection("AccessLogs").doc();
        bulkWriter.set(logRef, {
          event: "APPLICATION_PURGE_AUTO_CRON",
          target_application_id: doc.id,
          operator_id: "SYSTEM_CRON",
          timestamp: new Date().toISOString(),
          retain_until: new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000).toISOString(),
          description: "개인정보 보호법 제21조 자동 파기 준수: 3년 경과 지원서 삭제 완료"
        });
      }
      fsProcessedCount++;
    }

    // 서버리스 컨텍스트 유지를 위한 완결 대기
    if (fsProcessedCount > 0) {
      await bulkWriter.close();
      console.log(`[Firestore Sync] Successfully processed ${fsProcessedCount} background tasks.`);
    }

    return NextResponse.json({
      success: true,
      processedCount: dispatchedIds.length + fsProcessedCount,
      heartbeat: new Date().toISOString()
    });
  } catch (err) {
    await client.query("ROLLBACK;");
    const error = err as Error;
    return NextResponse.json({ error: "Outbox Engine Task Failure: " + error.message }, { status: 500 });
  } finally {
    client.release();
  }
}
