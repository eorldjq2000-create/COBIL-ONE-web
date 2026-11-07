import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import type { SeedData } from './seed';
import type { SeededKpiData } from './pgr7_kpi_seed';

export async function seedProductComparisons(db: Client, seed: SeedData, kpi: SeededKpiData) {
  // 90/180/365일 집계에 서로 다른 유효 수주가 포함되도록 한다.
  for (const [ageDays, itemId, amount] of [
    [120, kpi.itemBId, '165000'],
    [240, kpi.itemCId, '82500'],
  ] as const) {
    const orderId = randomUUID();
    await db.query(
      `INSERT INTO app.sales_order
         (id, company_id, document_no, party_id, order_date,
          supply_amount_krw, total_amount_krw, status, created_at)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - $5::int, $6, $6, 'APPROVED',
               clock_timestamp() - make_interval(days => $5::int))`,
      [orderId, seed.companyAId, `SO-PARITY-${ageDays}`, kpi.partyTop1Id, ageDays, amount]
    );
    await db.query(
      `INSERT INTO app.sales_order_line
         (id, company_id, sales_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw)
       VALUES ($1, $2, $3, 1, $4, 1, $5::bigint, $5::bigint)`,
      [randomUUID(), seed.companyAId, orderId, itemId, amount]
    );
  }

  const companyBItemId = randomUUID();
  const companyBOrderId = randomUUID();
  await db.query(
    `INSERT INTO app.item (id, company_id, sku, name, base_uom_id)
     VALUES ($1, $2, 'ITEM-B-ONLY', '회사 B 전용 품목', $3)`,
    [companyBItemId, seed.companyBId, seed.uomId]
  );
  await db.query(
    `INSERT INTO app.sales_order
       (id, company_id, document_no, party_id, order_date,
        supply_amount_krw, tax_amount_krw, total_amount_krw, status)
     SELECT $1, $2, 'SO-B-RECENT', id, CURRENT_DATE, 44444, 4444, 48888, 'APPROVED'
     FROM app.party WHERE company_id = $2 AND party_code = 'PT-B-01'`,
    [companyBOrderId, seed.companyBId]
  );
  await db.query(
    `INSERT INTO app.sales_order_line
       (id, company_id, sales_order_id, line_no, item_id, quantity, unit_price,
        supply_amount_krw, tax_amount_krw)
     VALUES ($1, $2, $3, 1, $4, 2, 22222, 44444, 4444)`,
    [randomUUID(), seed.companyBId, companyBOrderId, companyBItemId]
  );
  return { companyBItemId };
}
