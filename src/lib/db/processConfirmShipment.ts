import { PoolClient } from "pg";
import { getPgPoolConnection } from "@/lib/db/pgConnection";

export interface ShipmentDetails {
  shipmentId: string;
  productId: string;
  quantity: number;
  warehouseId: string;
  company_code?: string;
}

export async function processConfirmShipment(details: ShipmentDetails) {
  const pool = getPgPoolConnection();
  const client: PoolClient = await pool.connect();

  try {
    // 1. ACID 일관성 획득을 위한 단일 물리 트랜잭션 초기화 (Read Committed)
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED;");

    // 2. 비관적 락을 통한 해당 품목의 기존 수불 원장 잠금 및 강한 일관성 재고 검증
    const lockQuery = `
      SELECT COALESCE(SUM(quantity), 0) AS current_stock
      FROM InventoryLedger
      WHERE product_id = $1
      FOR UPDATE;
    `;
    const lockRes = await client.query(lockQuery, [details.productId]);
    const currentStock = Number(lockRes.rows[0]?.current_stock || 0);

    if (currentStock < details.quantity) {
      throw new Error(`[SCM 초과출하 차단] 가용 재고 부족: 현재고 ${currentStock}개, 요청 수량 ${details.quantity}개`);
    }

    // 3. 통합 재고 수불 원장(InventoryLedger)에 출하 변동분 기입
    const ledgerQuery = `
      INSERT INTO InventoryLedger (product_id, warehouse_id, quantity, transaction_type, reference_id)
      VALUES ($1, $2, $3, 'OUTBOUND', $4)
      RETURNING ledger_id;
    `;
    const ledgerValues = [details.productId, details.warehouseId, -details.quantity, details.shipmentId];
    const ledgerResult = await client.query(ledgerQuery, ledgerValues);
    const ledgerId = ledgerResult.rows[0].ledger_id;

    // 4. OutboundTransactions 테이블에 메시지 아웃박스 데이터 결합 기입 (원자적 이중 쓰기 차단)
    const outboxQuery = `
      INSERT INTO OutboundTransactions (aggregate_id, aggregate_type, event_type, payload, processed)
      VALUES ($1, 'SHIPMENT_CONFIRM', 'ShipmentConfirmedEvent', $2, false)
      RETURNING outbox_id;
    `;
    const eventPayload = {
      ledgerId,
      shipmentId: details.shipmentId,
      productId: details.productId,
      quantity: details.quantity,
      warehouseId: details.warehouseId,
      company_code: details.company_code,
      processedTimestamp: new Date().toISOString()
    };
    await client.query(outboxQuery, [details.shipmentId, JSON.stringify(eventPayload)]);

    // 5. 모든 작업이 성공 시 원자적으로 데이터베이스 최종 반영 수행
    await client.query("COMMIT;");
    return { success: true, ledgerId };
  } catch (error) {
    // 단 하나의 쿼리라도 예외 발생 시 완전 무효화 수행하여 불일치 상태 원천 봉쇄
    await client.query("ROLLBACK;");
    console.error("[SCM Outbox Fault Triggered] Rolling back entire session.", error);
    throw error;
  } finally {
    client.release();
  }
}
