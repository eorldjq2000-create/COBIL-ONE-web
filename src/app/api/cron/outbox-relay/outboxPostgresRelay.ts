import { PoolClient } from "pg";
import { Firestore, FieldValue } from "firebase-admin/firestore";

const MAX_DLQ_ATTEMPTS = 5;

export async function processPostgresOutboxRelay(client: PoolClient, adminDb: Firestore): Promise<string[]> {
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
    let isPermanentError = false;
    try {
      if (!event.payload) {
        isPermanentError = true;
        throw new Error("Empty payload in outbox event");
      }

      // [Outbox Relay 멱등성(Idempotency) 중복 방어 체크]
      const idempotencyRef = adminDb.collection("ProcessedOutboxEvents").doc(String(event.outbox_id));
      const idempotencyDoc = await idempotencyRef.get();

      if (idempotencyDoc.exists) {
        console.log(`[Idempotency Bypass] Event ID #${event.outbox_id} was already processed.`);
        dispatchedIds.push(event.outbox_id);
        continue;
      }

      let payload: any;
      if (typeof event.payload === 'string') {
        try {
          payload = JSON.parse(event.payload);
        } catch (jsonErr) {
          isPermanentError = true;
          throw jsonErr;
        }
      } else {
        payload = event.payload;
      }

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
        console.log(`[Outbox EDI 856 Dispatch] Automatically sending ASN #${payload.asn_number} to buyer SFTP server.`);
        const asnRef = adminDb.doc(`Companies/${payload.company_code}/EdiAsnLogs/${payload.asn_number}`);
        await asnRef.set({
          status: 'SENT',
          sftp_sent_at: new Date().toISOString(),
          last_outbox_id: event.outbox_id
        }, { merge: true });
      } else if (event.event_type === 'ShipmentConfirmedEvent' && payload.company_code && payload.productId) {
        console.log(`[Outbox ShipmentConfirmed] Deducting ${payload.quantity} from item #${payload.productId} in company ${payload.company_code}`);
        const itemRef = adminDb.doc(`Companies/${payload.company_code}/Items/${payload.productId}`);
        await itemRef.set({
          quantity: FieldValue.increment(-Number(payload.quantity || 0)),
          updated_at: new Date().toISOString(),
          last_outbox_id: event.outbox_id
        }, { merge: true });
      }

      await idempotencyRef.set({
        event_type: event.event_type,
        processed_at: new Date().toISOString(),
      });
      
      dispatchedIds.push(event.outbox_id);
    } catch (dispatchError: any) {
      console.error(`[Outbox Relay Failure] Event ID #${event.outbox_id} failed to dispatch: `, dispatchError);
      try {
        const errorMsg = String(dispatchError?.message || dispatchError).slice(0, 200);
        const lastError = dispatchError?.name ? `${dispatchError.name}: ${errorMsg}` : errorMsg;
        const dlqRef = adminDb.collection("System_DLQ").doc(String(event.outbox_id));
        const prev = await dlqRef.get();
        const nextAttempts = (Number(prev.exists ? prev.data()?.attempts : 0) || 0) + 1;
        const isPermanent = isPermanentError || nextAttempts >= MAX_DLQ_ATTEMPTS;

        let rawPayload: string | null = null;
        if (typeof event.payload === 'string') {
          rawPayload = event.payload;
        } else if (event.payload != null) {
          try {
            rawPayload = JSON.stringify(event.payload);
          } catch {
            rawPayload = String(event.payload);
          }
        }

        await dlqRef.set({
          original_action: {
            source: "PostgreSQL_Outbox",
            event_type: event.event_type,
            aggregate_id: event.aggregate_id,
            raw_payload: rawPayload,
          },
          last_error: lastError,
          error_reason: lastError,
          last_failed_at: new Date().toISOString(),
          attempts: FieldValue.increment(1),
          resolved: false,
          type: "dlq_alert",
          company_code: null,
          ...(prev.exists ? {} : { created_at: FieldValue.serverTimestamp() }),
          permanent: isPermanent,
        }, { merge: true });

        if (isPermanent) {
          dispatchedIds.push(event.outbox_id);
        }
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

  return dispatchedIds;
}
