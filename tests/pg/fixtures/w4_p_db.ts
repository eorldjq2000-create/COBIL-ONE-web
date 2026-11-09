import crypto from 'node:crypto';
import { Client } from 'pg';
import { initTestDb, createTestToken, makeReq, adminConfig, TestEnv } from './pgr3_0_fixture';

export interface PurchasingTestEnv extends TestEnv {
  tokenA: string;
  tokenB: string;
  tokenRO: string;
  supplierAId: string;
  supplierBId: string;
  warehouseAId: string;
}

export async function withAdmin<T>(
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

export async function initPurchasingDb(prefix = 'w4_p'): Promise<PurchasingTestEnv> {
  const env = await initTestDb(prefix);
  const actions = ['create', 'read', 'update', 'cancel', 'approve'];
  const rTypes = [
    'purchase_requisition',
    'purchase_requisition_line',
    'purchase_order',
    'purchase_order_line',
    'request_for_quote',
    'supplier_quote',
    'purchase_recommendation_queue',
    'goods_receipt',
    'goods_receipt_line',
    'purchase_match',
    'item',
    'party',
    'stock_balance',
    'warehouse',
    'approval_instance',
  ];

  let supplierAId = crypto.randomUUID();
  let supplierBId = crypto.randomUUID();
  let warehouseAId = crypto.randomUUID();

  await withAdmin(env, async (c) => {
    // 1. Grant permissions to members
    for (const rt of rTypes) {
      for (const act of actions) {
        await c.query(
          `INSERT INTO app.permission_grant (
            id, company_id, member_id, action, resource_type, scope_type, valid_from
          ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, act, rt]
        );
        await c.query(
          `INSERT INTO app.permission_grant (
            id, company_id, member_id, action, resource_type, scope_type, valid_from
          ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), env.seed.companyBId, env.seed.memberBId, act, rt]
        );
      }
    }

    // 2. Seed suppliers (parties)
    await c.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status)
       VALUES ($1, $2, 'VENDOR-A', '공급사A', '공급사A', 'ACTIVE')`,
      [supplierAId, env.seed.companyAId]
    );
    await c.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status)
       VALUES ($1, $2, 'VENDOR-B', '공급사B', '공급사B', 'ACTIVE')`,
      [supplierBId, env.seed.companyBId]
    );

    // 3. Seed warehouse
    await c.query(
      `INSERT INTO app.warehouse (id, company_id, code, name, status)
       VALUES ($1, $2, 'WH-MAIN', '메인창고', 'ACTIVE')`,
      [warehouseAId, env.seed.companyAId]
    );

    // 4. Seed approval definition for PO
    const approverUserAuthId = crypto.randomUUID();
    const approverMemberId = crypto.randomUUID();
    await c.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status)
       VALUES ($1, $2, $3, '발주결재자', 'ACTIVE')`,
      [approverMemberId, env.seed.companyAId, approverUserAuthId]
    );
    await c.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from)
       VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
      [crypto.randomUUID(), env.seed.companyAId, approverMemberId]
    );
    await c.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, valid_from
      ) VALUES ($1, $2, $3, 'approve', 'approval_instance', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, approverMemberId]
    );

    const defId = crypto.randomUUID();
    const condSnap = JSON.stringify({
      schema_version: 1,
      condition: {},
      form: { fields: [], signature_required: false },
    });
    await c.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_PO', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
      [defId, env.seed.companyAId, condSnap]
    );
    await c.query(
      `INSERT INTO app.approval_definition_step (
        id, company_id, definition_id, step_no, completion_rule, approver_rule
      ) VALUES ($1, $2, $3, 1, 'ALL', $4::jsonb)`,
      [
        crypto.randomUUID(),
        env.seed.companyAId,
        defId,
        JSON.stringify({ type: 'MEMBER', member_id: approverMemberId }),
      ]
    );
  });

  return {
    ...env,
    tokenA: await createTestToken(env.seed.userAId),
    tokenB: await createTestToken(env.seed.userBId),
    tokenRO: await createTestToken(env.readOnlyUserAuthId),
    supplierAId,
    supplierBId,
    warehouseAId,
  };
}
