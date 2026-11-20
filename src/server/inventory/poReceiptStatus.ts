import { PoolClient } from 'pg';

// 발주 헤더 입고 상태를 입고 합격 수량 합에서 매번 다시 계산한다(Odoo purchase_stock _compute_receipt_status 기준).
// 증분 계산을 하지 않아 중간에 빠진 입고가 있어도 상태가 어긋나지 않는다. 헤더는 호출 전에 FOR UPDATE 로 잠겨 있어야 한다.
// 합계 기준은 잔량 검사(receipt.ts validateReceiptLines)와 같다: 취소되지 않은 입고 줄의 accepted_quantity.
// ponytail: 올리는 방향만 계산한다 — 입고 취소 경로가 생기면 그때 되내리기(RECEIVED→PARTIALLY_RECEIVED)를 넣는다.
export async function syncPurchaseOrderReceiptStatus(
  client: PoolClient,
  companyId: string,
  memberId: string,
  poId: string
): Promise<void> {
  const rows = (
    await client.query<{ quantity: string; rec: string }>(
      `SELECT pol.quantity, COALESCE(SUM(grl.accepted_quantity), 0) AS rec
       FROM app.purchase_order_line pol
       LEFT JOIN app.goods_receipt_line grl
         ON grl.company_id = pol.company_id AND grl.purchase_order_line_id = pol.id AND grl.cancelled_at IS NULL
       WHERE pol.company_id = $1 AND pol.purchase_order_id = $2 AND pol.cancelled_at IS NULL
       GROUP BY pol.id, pol.quantity`,
      [companyId, poId]
    )
  ).rows;
  if (rows.length === 0) return;
  const full = rows.every((r) => Number(r.rec) >= Number(r.quantity));
  const any = rows.some((r) => Number(r.rec) > 0);
  const next = full ? 'RECEIVED' : any ? 'PARTIALLY_RECEIVED' : null;
  if (!next) return;
  await client.query(
    `UPDATE app.purchase_order
     SET status = $3, row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $4
     WHERE company_id = $1 AND id = $2 AND status <> $3`,
    [companyId, poId, next, memberId]
  );
}
