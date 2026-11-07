import type { Client } from 'pg';
import type { SeedData } from './seed';

export interface SeededKpiData {
  partyTop1Id: string;
  partyTop2Id: string;
  itemAId: string;
  itemBId: string;
  itemCId: string;
}

export async function seedKpiData(client: Client, seed: SeedData): Promise<SeededKpiData> {
  const partyTop1Id = '00000000-0000-7000-9000-000000000001';
  const partyTop2Id = '00000000-0000-7000-9000-000000000002';
  const itemAId = '00000000-0000-7000-9000-000000000003';
  const itemBId = '00000000-0000-7000-9000-000000000004';
  const itemCId = '00000000-0000-7000-9000-000000000005';

  await client.query(
    `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, created_at) VALUES
     ($1, $3, 'PT-TOP1', '주식회사 일등고객', '일등고객', '2026-05-01 01:00:00+09'),
     ($2, $3, 'PT-TOP2', '주식회사 이등고객', '이등고객', '2026-05-01 02:00:00+09')`,
    [partyTop1Id, partyTop2Id, seed.companyAId]
  );

  await client.query(
    `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, status) VALUES
     ($1, $4, 'ITEM-A', '황금 베어링 A', $5, 'ACTIVE'),
     ($2, $4, 'ITEM-B', '은빛 샤프트 B', $5, 'ACTIVE'),
     ($3, $4, 'ITEM-C', '동 파이프 C', $5, 'ACTIVE')`,
    [itemAId, itemBId, itemCId, seed.companyAId, seed.uomId]
  );

  // 1. Sales orders for Company A in 2026-05
  // SO-1: At 2026-04-30 16:00:00+00 UTC (= 2026-05-01 01:00:00 KST, UTC/KST 9시간 경계 케이스)
  const so1Id = '00000000-0000-7000-9000-000000000011';
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, document_no, party_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_at
    ) VALUES ($1, $2, 'SO-202605-001', $3, '2026-05-01', 800000, 80000, 880000, 'APPROVED', '2026-04-30 16:00:00+00')`,
    [so1Id, seed.companyAId, partyTop1Id]
  );
  await client.query(
    `INSERT INTO app.sales_order_line (
      id, company_id, sales_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw, created_at
    ) VALUES ('00000000-0000-7000-9000-000000000021', $1, $2, 1, $3, 10, 80000, 800000, 80000, '2026-04-30 16:00:00+00')`,
    [seed.companyAId, so1Id, itemAId]
  );

  // SO-2: At 2026-05-15 10:00:00+09
  const so2Id = '00000000-0000-7000-9000-000000000012';
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, document_no, party_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_at
    ) VALUES ($1, $2, 'SO-202605-002', $3, '2026-05-15', 200000, 20000, 220000, 'FULFILLED', '2026-05-15 10:00:00+09')`,
    [so2Id, seed.companyAId, partyTop2Id]
  );
  await client.query(
    `INSERT INTO app.sales_order_line (
      id, company_id, sales_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw, created_at
    ) VALUES ('00000000-0000-7000-9000-000000000022', $1, $2, 1, $3, 5, 40000, 200000, 20000, '2026-05-15 10:00:00+09')`,
    [seed.companyAId, so2Id, itemBId]
  );

  // SO-CANCELLED & SO-REJECTED (제외 대상)
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, document_no, party_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_at
    ) VALUES ('00000000-0000-7000-9000-000000000013', $1, 'SO-202605-CAN', $2, '2026-05-10', 500000, 50000, 550000, 'CANCELLED', '2026-05-10 10:00:00+09')`,
    [seed.companyAId, partyTop1Id]
  );
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, document_no, party_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_at, cancelled_at, cancelled_by, cancel_reason
    ) VALUES ('00000000-0000-7000-9000-000000000014', $1, 'SO-202605-REJ', $2, '2026-05-11', 300000, 30000, 330000, 'DRAFT', '2026-05-11 10:00:00+09', clock_timestamp(), $3, '반려')`,
    [seed.companyAId, partyTop2Id, seed.memberAId]
  );

  // SO-RECENT-001 (유효): 최근 90일 내 생성
  const soRecentId = '00000000-0000-7000-9000-000000000016';
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, document_no, party_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_at
    ) VALUES ($1, $2, 'SO-RECENT-001', $3, CURRENT_DATE, 550000, 55000, 605000, 'APPROVED', clock_timestamp())`,
    [soRecentId, seed.companyAId, partyTop1Id]
  );
  await client.query(
    `INSERT INTO app.sales_order_line (
      id, company_id, sales_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw, created_at
    ) VALUES
     ('00000000-0000-7000-9000-000000000023', $1, $2, 1, $3, 10, 30000, 300000, 30000, clock_timestamp()),
     ('00000000-0000-7000-9000-000000000024', $1, $2, 2, $4, 5, 40000, 200000, 20000, clock_timestamp()),
     ('00000000-0000-7000-9000-000000000027', $1, $2, 3, $5, 2, 25000, 50000, 5000, clock_timestamp())`,
    [seed.companyAId, soRecentId, itemAId, itemBId, itemCId]
  );

  // SO-RECENT-CAN (취소 수주): 최근 생성되었으나 CANCELLED 상태 및 라인 포함
  const soRecentCanId = '00000000-0000-7000-9000-000000000017';
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, document_no, party_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_at
    ) VALUES ($1, $2, 'SO-RECENT-CAN-001', $3, CURRENT_DATE, 500000, 50000, 550000, 'CANCELLED', clock_timestamp())`,
    [soRecentCanId, seed.companyAId, partyTop1Id]
  );
  await client.query(
    `INSERT INTO app.sales_order_line (
      id, company_id, sales_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw, created_at
    ) VALUES ('00000000-0000-7000-9000-000000000025', $1, $2, 1, $3, 10, 50000, 500000, 50000, clock_timestamp())`,
    [seed.companyAId, soRecentCanId, itemAId]
  );

  // Company B 데이터 (테넌트 격리)
  const partyBId = '00000000-0000-7000-9000-000000000006';
  await client.query(
    `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, created_at) VALUES
     ($1, $2, 'PT-B-01', '회사B거래처', '회사B거래처', '2026-05-15 10:00:00+09')`,
    [partyBId, seed.companyBId]
  );
  await client.query(
    `INSERT INTO app.sales_order (
      id, company_id, document_no, party_id, order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_at
    ) VALUES ('00000000-0000-7000-9000-000000000015', $1, 'SO-B-001', $2, '2026-05-15', 9999999, 999999, 10999998, 'APPROVED', '2026-05-15 10:00:00+09')`,
    [seed.companyBId, partyBId]
  );

  // 지출, 생산, 결재 데이터
  const expClaim1Id = '00000000-0000-7000-9000-000000000031';
  await client.query(
    `INSERT INTO app.expense_claim (id, company_id, document_no, claimant_id, expense_date, status, created_at)
     VALUES ($1, $2, 'EXP-202605-001', $3, '2026-05-01', 'APPROVED', '2026-04-30 17:00:00+00')`,
    [expClaim1Id, seed.companyAId, seed.memberAId]
  );
  await client.query(
    `INSERT INTO app.expense_line (id, company_id, expense_claim_id, line_no, amount_krw, tax_amount_krw, created_at)
     VALUES ('00000000-0000-7000-9000-000000000041', $1, $2, 1, 100000, 10000, '2026-04-30 17:00:00+00')`,
    [seed.companyAId, expClaim1Id]
  );
  await client.query(
    `INSERT INTO app.production_order (id, company_id, document_no, item_id, bom_id, planned_quantity, status)
     VALUES
     ('00000000-0000-7000-9000-000000000051', $1, 'PO-001', $2, '00000000-0000-7000-9000-000000000061', 10, 'IN_PROGRESS'),
     ('00000000-0000-7000-9000-000000000052', $1, 'PO-002', $2, '00000000-0000-7000-9000-000000000061', 20, 'COMPLETED')`,
    [seed.companyAId, itemAId]
  );
  await client.query(
    `INSERT INTO app.approval_instance (id, company_id, definition_id, document_type, document_id, requester_id, organization_snapshot, condition_snapshot, status)
     VALUES ('00000000-0000-7000-9000-000000000071', $1, '00000000-0000-7000-9000-000000000081', 'sales_order', $2, $3, '{}'::jsonb, '{}'::jsonb, 'IN_PROGRESS')`,
    [seed.companyAId, so1Id, seed.memberAId]
  );

  return { partyTop1Id, partyTop2Id, itemAId, itemBId, itemCId };
}
