import { NextRequest, NextResponse } from "next/server";
import { getPgPoolConnection } from "@/lib/db/pgConnection";
import { getAdminDb } from "@/lib/firebase-admin";

// Vercel Serverless Function 최대 실행 시간 30분 연장 명시
export const maxDuration = 1800;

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
        // [비동기 이송 모사]: 카프카 또는 외부 메시지 버스 전송 성공 가정
        dispatchedIds.push(event.outbox_id);
      } catch (dispatchError) {
        console.error(`[Outbox Relay Failure] Event ID #${event.outbox_id} failed to dispatch: `, dispatchError);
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
    const companiesSnap = await adminDb.collection("Companies").get();
    for (const companyDoc of companiesSnap.docs) {
      const companyRef = companyDoc.ref;

      // 3-1. 30분 경과한 Firestore 가예약 재고 자동 해제
      const staleTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const reservationsSnap = await companyRef.collection("InventoryReservations")
        .where("status", "==", "RESERVED")
        .where("created_at", "<", staleTime)
        .limit(20) // 청킹
        .get();

      if (!reservationsSnap.empty) {
        const batch = adminDb.batch();
        for (const doc of reservationsSnap.docs) {
          batch.update(doc.ref, { status: "RELEASED", released_at: new Date().toISOString() });
        }
        await batch.commit();
        console.log(`[Firestore Sync] Released ${reservationsSnap.size} expired reservations for company ${companyDoc.id}`);
      }

      // 3-2. Firestore TransactionalOutbox PENDING 이벤트 발송 및 처리 완료
      const fsOutboxSnap = await companyRef.collection("TransactionalOutbox")
        .where("status", "==", "PENDING")
        .limit(20) // 청킹
        .get();

      if (!fsOutboxSnap.empty) {
        const batch = adminDb.batch();
        for (const doc of fsOutboxSnap.docs) {
          batch.update(doc.ref, { status: "PROCESSED", processed_at: new Date().toISOString() });
        }
        await batch.commit();
        console.log(`[Firestore Outbox] Processed ${fsOutboxSnap.size} events for company ${companyDoc.id}`);
      }

      // 3-3. 개인정보 보호법 제21조 의무 준수: 3년 경과 지원서 자동 파기 (Batch Purge)
      const threeYearsAgo = new Date(Date.now() - 3 * 365 * 24 * 60 * 60 * 1000).toISOString();
      const expiredAppsSnap = await companyRef.collection("Applications")
        .where("created_at", "<", threeYearsAgo)
        .limit(20) // 청킹
        .get();

      if (!expiredAppsSnap.empty) {
        const batch = adminDb.batch();
        for (const doc of expiredAppsSnap.docs) {
          batch.delete(doc.ref);

          // WORM 감사 로그 영구 분리 적치
          const logRef = companyRef.collection("AccessLogs").doc();
          batch.set(logRef, {
            event: "APPLICATION_PURGE_AUTO_CRON",
            target_application_id: doc.id,
            operator_id: "SYSTEM_CRON",
            timestamp: new Date().toISOString(),
            retain_until: new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000).toISOString(),
            description: "개인정보 보호법 제21조 자동 파기 준수: 3년 경과 지원서 삭제 완료"
          });
        }
        await batch.commit();
        console.log(`[Compliance TTL] Auto-purged ${expiredAppsSnap.size} expired applications for company ${companyDoc.id}`);
      }
    }

    return NextResponse.json({
      success: true,
      processedCount: dispatchedIds.length,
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
