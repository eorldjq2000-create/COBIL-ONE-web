import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { canActOnCurrentStep, stepProgress } from '../../src/lib/approval/lineHelpers';
import {
  type ApprovalEnv, callAct, callInbox, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';

interface LegacyStep {
  uid?: string;
  status: string;
  mode?: 'ALL' | 'ANY';
  approvers?: { uid: string; status: string }[];
}

interface LegacyDocument {
  status: string;
  requester_uid: string;
  current_step_index: number;
  approval_line: LegacyStep[];
}

async function createOrder(env: ApprovalEnv, amount = 1000) {
  const orderId = crypto.randomUUID();
  await env.admin.query(
    `INSERT INTO app.purchase_order (id, company_id, branch_id, tax_unit_id, created_by, document_no, supplier_id,
      order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, currency_code)
     VALUES ($1,$2,null,$3,$4,$5,$6,CURRENT_DATE,$7,0,$7,'DRAFT','KRW')`,
    [orderId, env.seed.companyAId, env.seed.taxUnitAId, env.seed.memberAId, `PO-${orderId.slice(0, 8)}`, env.seed.partyId, amount]
  );
  await env.admin.query(
    `INSERT INTO app.purchase_order_line (company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw)
     VALUES ($1,$2,1,$3,1,$4,$5,0)`, [env.seed.companyAId, orderId, env.seed.itemId, amount, amount]
  );
  return { orderId, amount: String(amount) };
}

async function assignRole(env: ApprovalEnv, memberId: string, roleCode: string) {
  const ex = await env.admin.query<{ id: string }>(`SELECT id FROM app.role_grade WHERE company_id = $1 AND code = $2`, [env.seed.companyAId, roleCode]);
  let rgId = ex.rows[0]?.id;
  if (!rgId) {
    const nextRank = (await env.admin.query<{ m: number }>(`SELECT COALESCE(MAX(rank_no), 0) + 1 as m FROM app.role_grade WHERE company_id = $1`, [env.seed.companyAId])).rows[0].m;
    const ins = await env.admin.query<{ id: string }>(`INSERT INTO app.role_grade (id, company_id, code, name, rank_no) VALUES ($1,$2,$3,$3,$4) RETURNING id`, [crypto.randomUUID(), env.seed.companyAId, roleCode, nextRank]);
    rgId = ins.rows[0].id;
  }
  await env.admin.query(
    `INSERT INTO app.permission_grant (id, company_id, member_id, role_grade_id, action, resource_type, scope_type, valid_from)
     VALUES ($1, $2, $3, $4, 'approve', 'approval_instance', 'COMPANY', clock_timestamp() - interval '1 hour')
     ON CONFLICT DO NOTHING`,
    [crypto.randomUUID(), env.seed.companyAId, memberId, rgId]
  );
}

async function compareWithEngine(env: ApprovalEnv, instanceId: string, legacy: LegacyDocument) {
  const instance = await env.admin.query(
    `SELECT status FROM app.approval_instance WHERE company_id = $1 AND id = $2`, [env.seed.companyAId, instanceId]
  );
  expect(instance.rows[0].status).toBe(legacy.status);
  const steps = await env.admin.query<{ step_no: number; completion_rule: string; status: string }>(
    `SELECT definition.step_no, definition.completion_rule, step.status
     FROM app.approval_step_instance step
     JOIN app.approval_definition_step definition ON definition.id = step.definition_step_id
     WHERE step.company_id = $1 AND step.approval_instance_id = $2`, [env.seed.companyAId, instanceId]
  );
  for (const [index, legacyStep] of legacy.approval_line.entries()) {
    const rows = steps.rows.filter((step) => step.step_no === index + 1);
    expect(rows.length).toBeGreaterThan(0);
    const engineProgress = {
      approved: rows.filter((step) => step.status === 'APPROVED').length,
      total: rows.length,
      mode: rows[0].completion_rule,
      isComplete: rows.every((step) => ['APPROVED', 'SKIPPED'].includes(step.status)),
    };
    expect(engineProgress).toEqual(stepProgress(legacyStep));
  }

  const candidates = [
    [env.seed.memberAId, env.tokenA], [env.memberBId, env.tokenB],
    [env.memberCId, env.tokenC], [env.memberDId, env.tokenD],
    [env.seed.memberNoPermId, env.tokenNoPerm],
  ];
  for (const [memberId, token] of candidates) {
    const inbox = await callInbox(env, token);
    const canActInEngine = inbox.status === 200 && inbox.body.rows.some((row: { instance_id: string }) => row.instance_id === instanceId);
    expect(canActInEngine).toBe(canActOnCurrentStep(legacy, memberId));
  }
}

describe('PGR7-APR: 엔진과 옛 lineHelpers parity', () => {
  let env: ApprovalEnv;
  const condSnap = JSON.stringify({ schema_version: 1, condition: {}, form: { fields: [], signature_required: false } });

  beforeAll(async () => {
    env = await initApprovalDb();
    await env.admin.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       SELECT gen_random_uuid(), $1, id, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour'
       FROM app.member WHERE company_id=$1 AND id=ANY($2::uuid[])`,
      [env.seed.companyAId, [env.memberBId, env.memberCId, env.memberDId]]
    );
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it.each([
    { label: '단일 ALL', code: 'SINGLE', count: 1, mode: 'ALL' as const },
    { label: '2인 ALL', code: 'ALL', count: 2, mode: 'ALL' as const },
    { label: '2인 ANY', code: 'ANY', count: 2, mode: 'ANY' as const },
  ])('$label: submit/act 각 시점의 처리 가능자와 진행률 대조', async ({ code, count, mode }) => {
    await env.admin.query("UPDATE app.approval_definition SET status='INACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    const roleCode = `PARITY_${code}`;
    if (count === 2) {
      await assignRole(env, env.memberBId, roleCode);
      await assignRole(env, env.memberCId, roleCode);
    }

    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, $3, 1, 'PURCHASE_ORDER', $4, 'ACTIVE')`,
      [defId, env.seed.companyAId, `DEF_${code}`, condSnap]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, $4, $5)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, mode,
        JSON.stringify(count === 1 ? { type: 'MEMBER', member_id: env.memberBId } : { type: 'ROLE', role_code: roleCode })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 2, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberDId })]
    );

    const first: LegacyStep = count === 1
      ? { uid: env.memberBId, status: 'PENDING' }
      : { status: 'PENDING', mode, approvers: [
        { uid: env.memberBId, status: 'PENDING' }, { uid: env.memberCId, status: 'PENDING' },
      ] };
    const legacy: LegacyDocument = {
      status: 'IN_PROGRESS', requester_uid: env.seed.memberAId, current_step_index: 0,
      approval_line: [first, { uid: env.memberDId, status: 'PENDING' }],
    };

    const { orderId, amount } = await createOrder(env, 1000);
    const submit = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount });
    expect(submit.status).toBe(200);
    const instanceId = submit.body.id;
    let currentVersion = submit.body.row_version;
    await compareWithEngine(env, instanceId, legacy);

    const firstApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE', expected_version: currentVersion }, env.tokenB);
    expect(firstApproval.status).toBe(200);
    expect(firstApproval.body.status).toBe('IN_PROGRESS');
    currentVersion = firstApproval.body.row_version;
    if (first.approvers) first.approvers[0].status = 'APPROVED';
    if (count === 1 || mode === 'ANY') {
      first.status = 'APPROVED';
      legacy.current_step_index = 1;
    }
    await compareWithEngine(env, instanceId, legacy);

    if (count === 2 && mode === 'ALL') {
      const secondApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE', expected_version: currentVersion }, env.tokenC);
      expect(secondApproval.status).toBe(200);
      expect(secondApproval.body.status).toBe('IN_PROGRESS');
      currentVersion = secondApproval.body.row_version;
      first.approvers![1].status = 'APPROVED';
      first.status = 'APPROVED';
      legacy.current_step_index = 1;
      await compareWithEngine(env, instanceId, legacy);
    }

    const finalApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE', expected_version: currentVersion }, env.tokenD);
    expect(finalApproval.status).toBe(200);
    expect(finalApproval.body.status).toBe('APPROVED');
    legacy.approval_line[1].status = 'APPROVED';
    legacy.status = 'APPROVED';
    await compareWithEngine(env, instanceId, legacy);
  });
});
