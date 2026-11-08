import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, TestEnv, adminConfig } from './pgr3_0_fixture';

export interface InventoryTestFixture {
  env: TestEnv;
  client: Client;
  warehouseId: string;
  locMainId: string;
  locQcId: string;
  locScrapId: string;
  itemPlainId: string;
  itemLotId: string;
  itemSerialId: string;
  lotAId: string;
  poId: string;
  poLine1Id: string;
  poLine2Id: string;
  companyBId: string;
  warehouseBId: string;
  locBId: string;
  itemBId: string;
  userBId: string;
  memberBId: string;
}

export async function setupInventoryTestDb(prefix = 'w4_i'): Promise<InventoryTestFixture> {
  const env = await initTestDb(prefix);
  const client = new Client({ ...adminConfig, database: env.testDbName });
  await client.connect();

  const companyAId = env.seed.companyAId;
  const branchAId = env.seed.branchAId;
  const memberAId = env.seed.memberAId;
  const companyBId = env.seed.companyBId;
  const userBId = env.seed.userBId;
  const memberBId = env.seed.memberBId;

  // 권한 부여
  const rTypes = [
    'stock_receipt',
    'stock_movement',
    'inventory_count',
    'inventory_count_line',
    'inventory_lot',
    'inventory_serial',
    'warehouse',
    'stock_location',
    'stock_balance',
    'item',
    'party',
    'purchase_order',
    'goods_receipt',
  ];
  for (const rt of rTypes) {
    for (const act of ['create', 'read', 'update', 'cancel', 'approve']) {
      await client.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), companyAId, memberAId, act, rt]
      );
    }
  }

  // 창고 및 위치 생성
  const warehouseId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.warehouse (id, company_id, branch_id, code, name, warehouse_type)
     VALUES ($1, $2, $3, 'WH-A', '메인창고A', 'INTERNAL')`,
    [warehouseId, companyAId, branchAId]
  );

  const locMainId = crypto.randomUUID();
  const locQcId = crypto.randomUUID();
  const locScrapId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.stock_location (id, company_id, branch_id, warehouse_id, code, name, location_type) VALUES
     ($1, $2, $3, $4, 'LOC-MAIN', '일반보관', 'INTERNAL'),
     ($5, $2, $3, $4, 'LOC-QC', '검수대기', 'QC'),
     ($6, $2, $3, $4, 'LOC-SCRAP', '폐기구역', 'SCRAP')`,
    [locMainId, companyAId, branchAId, warehouseId, locQcId, locScrapId]
  );

  // 품목 3종 생성
  const itemPlainId = crypto.randomUUID();
  const itemLotId = crypto.randomUUID();
  const itemSerialId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, tracking_type, safety_stock_qty) VALUES
     ($1, $2, 'SKU-PLAIN-01', '일반품목', $3, 'NONE', 10),
     ($4, $2, 'SKU-LOT-01', 'LOT추적품목', $3, 'LOT', 20),
     ($5, $2, 'SKU-SERIAL-01', '시리얼추적품목', $3, 'SERIAL', 5)`,
    [itemPlainId, companyAId, env.seed.uomId, itemLotId, itemSerialId]
  );

  // LOT 생성
  const lotAId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.inventory_lot (id, company_id, item_id, lot_no, manufactured_on, expires_on, status)
     VALUES ($1, $2, $3, 'LOT-A-100', '2026-01-01', '2026-12-31', 'AVAILABLE')`,
    [lotAId, companyAId, itemLotId]
  );

  // 2행 발주서 생성
  const poId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.purchase_order (
      id, company_id, branch_id, document_no, supplier_id, order_date, total_amount_krw, status
    ) VALUES ($1, $2, $3, 'PO-2026-001', $4, CURRENT_DATE, 1500000, 'ISSUED')`,
    [poId, companyAId, branchAId, env.seed.partyId]
  );

  const poLine1Id = crypto.randomUUID();
  const poLine2Id = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.purchase_order_line (
      id, company_id, branch_id, purchase_order_id, line_no, item_id,
      quantity, unit_price, supply_amount_krw, tax_amount_krw
    ) VALUES
     ($1, $2, $3, $4, 1, $5, 100, 10000, 1000000, 100000),
     ($6, $2, $3, $4, 2, $7, 50, 10000, 500000, 50000)`,
    [poLine1Id, companyAId, branchAId, poId, itemPlainId, poLine2Id, itemLotId]
  );

  // Company B 격리용 픽스처
  const warehouseBId = crypto.randomUUID();
  const locBId = crypto.randomUUID();
  const itemBId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.warehouse (id, company_id, code, name, warehouse_type)
     VALUES ($1, $2, 'WH-B', '회사B창고', 'INTERNAL')`,
    [warehouseBId, companyBId]
  );
  await client.query(
    `INSERT INTO app.stock_location (id, company_id, warehouse_id, code, name, location_type)
     VALUES ($1, $2, $3, 'LOC-B', '회사B위치', 'INTERNAL')`,
    [locBId, companyBId, warehouseBId]
  );
  await client.query(
    `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, tracking_type)
     VALUES ($1, $2, 'SKU-B-01', '회사B품목', $3, 'NONE')`,
    [itemBId, companyBId, env.seed.uomId]
  );

  return {
    env,
    client,
    warehouseId,
    locMainId,
    locQcId,
    locScrapId,
    itemPlainId,
    itemLotId,
    itemSerialId,
    lotAId,
    poId,
    poLine1Id,
    poLine2Id,
    companyBId,
    warehouseBId,
    locBId,
    itemBId,
    userBId,
    memberBId,
  };
}

export async function teardownInventoryTestDb(fix?: InventoryTestFixture): Promise<void> {
  if (fix?.client) await fix.client.end();
  if (fix?.env?.testDbName) await cleanupTestDb(fix.env.testDbName);
}
