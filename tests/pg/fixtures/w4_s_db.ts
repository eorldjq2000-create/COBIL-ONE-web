import crypto from 'node:crypto';
import { Client } from 'pg';
import { initTestDb, createTestToken, cleanupTestDb, adminConfig, type TestEnv } from './pgr3_0_fixture';

export interface SalesTestEnv extends TestEnv {
  tokenA: string;
  tokenB: string;
  tokenNoPerm: string;
}

export async function withSalesAdmin<T>(
  env: Pick<TestEnv, 'testDbName'>,
  fn: (c: Client) => Promise<T>
): Promise<T> {
  const c = new Client({ ...adminConfig, database: env.testDbName });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export async function createTestFileObject(
  client: Client,
  companyId: string,
  branchId: string | null,
  options: {
    status?: 'AVAILABLE' | 'PENDING_UPLOAD' | 'QUARANTINED';
    mimeType?: string;
    sizeBytes?: number;
    originalName?: string;
  } = {}
): Promise<string> {
  const fileId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.file_object (
      id, company_id, branch_id, bucket, object_key, original_name,
      mime_type, size_bytes, status, created_at
    ) VALUES ($1, $2, $3, 'test-bucket', $4, $5, $6, $7, $8, clock_timestamp())`,
    [
      fileId,
      companyId,
      branchId,
      `test-key-${fileId}`,
      options.originalName || 'business_card.png',
      options.mimeType || 'image/png',
      options.sizeBytes || 1024,
      options.status || 'AVAILABLE',
    ]
  );
  return fileId;
}

export async function initSalesTestDb(prefix = 'w4_s'): Promise<SalesTestEnv> {
  const env = await initTestDb(prefix);
  const tokenA = await createTestToken(env.seed.userAId);
  const tokenB = await createTestToken(env.seed.userBId);
  const tokenNoPerm = await createTestToken(env.seed.userNoPermId);

  const actions = ['create', 'read', 'update', 'cancel', 'approve', 'delete'];
  const rTypes = [
    'sales_order',
    'sales_order_line',
    'sales_quotation',
    'sales_quotation_line',
    'sales_contract',
    'sales_return',
    'sales_return_line',
    'sales_fulfillment_link',
    'sales_target',
    'crm_lead',
    'crm_opportunity',
    'crm_activity',
    'crm_stage_history',
    'ocr_extraction_log',
    'file_object',
    'party',
    'item',
  ];

  await withSalesAdmin(env, async (c) => {
    await c.query('GRANT INSERT ON app.ocr_extraction_log TO cobil_app');
    for (const rt of rTypes) {
      for (const act of actions) {
        await c.query(
          `INSERT INTO app.permission_grant (
            id, company_id, member_id, action, resource_type, scope_type, valid_from
          ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')
           ON CONFLICT DO NOTHING`,
          [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, act, rt]
        );
        await c.query(
          `INSERT INTO app.permission_grant (
            id, company_id, member_id, action, resource_type, scope_type, valid_from
          ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')
           ON CONFLICT DO NOTHING`,
          [crypto.randomUUID(), env.seed.companyBId, env.seed.memberBId, act, rt]
        );
      }
    }
  });

  return { ...env, tokenA, tokenB, tokenNoPerm };
}

export async function cleanupSalesTestDb(env?: { testDbName: string }): Promise<void> {
  await cleanupTestDb(env?.testDbName);
}

// PGR143: 반품 시험용 — 수주 라인 quantity 만큼 SHIPPED 출하를 남긴다(출하 흐름 자체는 tests/pg/w4_l_* 가 시험한다).
export async function seedShippedLine(env: SalesTestEnv, orderId: string, lineId: string, quantity: number): Promise<string> {
  const shipmentId = crypto.randomUUID();
  await withSalesAdmin(env, async (c) => {
    await c.query(
      `INSERT INTO app.shipment (id, company_id, branch_id, document_no, sales_order_id, status, shipped_at, tracking_no)
       VALUES ($1, $2, $3, $4, $5, 'SHIPPED', clock_timestamp(), $6)`,
      [shipmentId, env.seed.companyAId, env.seed.branchAId, `SHP-T-${shipmentId.slice(0, 8)}`, orderId, shipmentId]
    );
    await c.query(
      `INSERT INTO app.shipment_line (id, company_id, branch_id, shipment_id, sales_order_line_id, item_id, quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, shipmentId, lineId, env.seed.itemId, quantity]
    );
  });
  return shipmentId;
}
