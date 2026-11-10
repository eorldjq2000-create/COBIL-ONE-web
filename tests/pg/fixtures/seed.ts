import { Client } from 'pg';
import crypto from 'node:crypto';

export interface SeedData {
  companyAId: string;
  taxUnitAId: string;
  branchAId: string;
  userAId: string;
  memberAId: string;
  userNoPermId: string;
  memberNoPermId: string;
  companyBId: string;
  userBId: string;
  memberBId: string;
  itemId: string;
  uomId: string;
  warehouseId: string;
  locationId: string;
  partyId: string;
  arAccountId: string;
  revAccountId: string;
  vatAccountId: string;
}

export async function seedTestData(client: Client): Promise<SeedData> {
  const companyAId = crypto.randomUUID();
  const taxUnitAId = crypto.randomUUID();
  const branchAId = crypto.randomUUID();
  const userAId = crypto.randomUUID();
  const memberAId = crypto.randomUUID();
  const userNoPermId = crypto.randomUUID();
  const memberNoPermId = crypto.randomUUID();

  const companyBId = crypto.randomUUID();
  const userBId = crypto.randomUUID();
  const memberBId = crypto.randomUUID();

  const uomId = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  const warehouseId = crypto.randomUUID();
  const locationId = crypto.randomUUID();
  const partyId = crypto.randomUUID();

  const arAccountId = crypto.randomUUID();
  const revAccountId = crypto.randomUUID();
  const vatAccountId = crypto.randomUUID();

  // 1. Company A & B
  await client.query(
    `INSERT INTO app.company (id, company_code, legal_name) VALUES ($1, $2, $3), ($4, $5, $6)`,
    [companyAId, `CO_A_${Date.now()}`, '테스트회사A', companyBId, `CO_B_${Date.now()}`, '테스트회사B']
  );

  // 2. Tax Unit & Branch for Company A
  await client.query(
    `INSERT INTO app.tax_unit (id, company_id, code, name, business_number) VALUES ($1, $2, $3, $4, $5)`,
    [taxUnitAId, companyAId, 'TAX_A', '본점사업장', '111-22-33333']
  );
  await client.query(
    `INSERT INTO app.branch (id, company_id, tax_unit_id, code, name) VALUES ($1, $2, $3, $4, $5)`,
    [branchAId, companyAId, taxUnitAId, 'BR_A', '본점']
  );

  // 3. Members
  await client.query(
    `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES
     ($1, $2, $3, '담당자A'),
     ($4, $5, $6, '권한없는자'),
     ($7, $8, $9, '담당자B')`,
    [memberAId, companyAId, userAId, memberNoPermId, companyAId, userNoPermId, memberBId, companyBId, userBId]
  );

  // 4. Memberships
  await client.query(
    `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES
     ($1, $2, $3, CURRENT_DATE, 'ACTIVE'),
     ($4, $5, $6, CURRENT_DATE, 'ACTIVE'),
     ($7, $8, $9, CURRENT_DATE, 'ACTIVE')`,
    [
      crypto.randomUUID(), companyAId, memberAId,
      crypto.randomUUID(), companyAId, memberNoPermId,
      crypto.randomUUID(), companyBId, memberBId,
    ]
  );

  // 5. Permissions (User A has full permissions in Company A; User B has full in Company B; UserNoPerm has BRANCH scope on branchA with dummy resource)
  await client.query(
    `INSERT INTO app.permission_grant (
      id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from
    ) VALUES
     ($1, $2, $3, '*', '*', 'COMPANY', NULL, clock_timestamp() - interval '1 hour'),
     ($4, $5, $6, '*', '*', 'COMPANY', NULL, clock_timestamp() - interval '1 hour'),
     ($7, $2, $8, 'read', 'placeholder', 'BRANCH', $9, clock_timestamp() - interval '1 hour')`,
    [crypto.randomUUID(), companyAId, memberAId, crypto.randomUUID(), companyBId, memberBId, crypto.randomUUID(), memberNoPermId, branchAId]
  );

  // 6. 회계연도 및 회계기간 설정 (2020년~2030년 전체 커버)
  const fyId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.fiscal_year (id, company_id, year_code, starts_on, ends_on, status)
     VALUES ($1, $2, 'FY_ALL', '2020-01-01', '2030-12-31', 'OPEN')`,
    [fyId, companyAId]
  );
  await client.query(
    `INSERT INTO app.accounting_period (id, company_id, fiscal_year_id, period_no, starts_on, ends_on, status)
     VALUES ($1, $2, $3, 1, '2020-01-01', '2030-12-31', 'OPEN')`,
    [crypto.randomUUID(), companyAId, fyId]
  );

  // 7. Accounts for Company A (108 매출채권, 401 상품매출, 255 부가세예수금)
  await client.query(
    `INSERT INTO app.account (id, company_id, code, name, account_type, normal_side, valid_from) VALUES
     ($1, $2, '108', '매출채권', 'ASSET', 'DEBIT', '2020-01-01'),
     ($3, $2, '401', '상품매출', 'REVENUE', 'CREDIT', '2020-01-01'),
     ($4, $2, '255', '부가세예수금', 'LIABILITY', 'CREDIT', '2020-01-01')`,
    [arAccountId, companyAId, revAccountId, vatAccountId]
  );

  // 8. UOM & Item
  await client.query(
    `INSERT INTO app.uom (id, company_id, code, name, dimension) VALUES ($1, $2, 'EA', '개', 'QUANTITY')`,
    [uomId, companyAId]
  );
  await client.query(
    `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, status) VALUES
     ($1, $2, 'SKU-001', '스마트 부품', $3, 'ACTIVE')`,
    [itemId, companyAId, uomId]
  );

  // 9. Warehouse & Stock Location
  await client.query(
    `INSERT INTO app.warehouse (id, company_id, code, name, status) VALUES
     ($1, $2, 'WH-01', '중앙물류창고', 'ACTIVE')`,
    [warehouseId, companyAId]
  );
  await client.query(
    `INSERT INTO app.stock_location (id, company_id, warehouse_id, code, name, location_type) VALUES
     ($1, $2, $3, 'LOC-01', '보관존1', 'INTERNAL')`,
    [locationId, companyAId, warehouseId]
  );

  // 10. Party (거래처)
  await client.query(
    `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name) VALUES
     ($1, $2, 'PT-01', '코빌상사', '코빌상사')`,
    [partyId, companyAId]
  );

  return {
    companyAId,
    taxUnitAId,
    branchAId,
    userAId,
    memberAId,
    userNoPermId,
    memberNoPermId,
    companyBId,
    userBId,
    memberBId,
    itemId,
    uomId,
    warehouseId,
    locationId,
    partyId,
    arAccountId,
    revAccountId,
    vatAccountId,
  };
}
