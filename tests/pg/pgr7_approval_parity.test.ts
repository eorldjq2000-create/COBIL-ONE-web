import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { canActOnCurrentStep, stepProgress } from '../../src/lib/approval/lineHelpers';
import {
  type ApprovalEnv, callAct, callInbox, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';
import { seedApprovalDefinition } from './fixtures/pgr7_approval_scenarios';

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

async function compareWithEngine(env: ApprovalEnv, instanceId: string, legacy: LegacyDocument) {
  const instance = await env.admin.query(
    `SELECT status FROM app.approval_instance WHERE company_id = $1 AND id = $2`,
    [env.seed.companyAId, instanceId]
  );
  expect(instance.rows[0].status).toBe(legacy.status);
  const steps = await env.admin.query<{ step_no: number; completion_rule: string; status: string }>(
    `SELECT definition.step_no, definition.completion_rule, step.status
     FROM app.approval_step_instance step
     JOIN app.approval_definition_step definition ON definition.id = step.definition_step_id
     WHERE step.company_id = $1 AND step.approval_instance_id = $2`,
    [env.seed.companyAId, instanceId]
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
    expect(inbox.status).toBe(200);
    const canActInEngine = inbox.body.rows.some((row: { instance_id: string }) => row.instance_id === instanceId);
    expect(canActInEngine).toBe(canActOnCurrentStep(legacy, memberId));
  }
}

describe('PGR7-APR: 엔진과 옛 lineHelpers parity', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    env = await initApprovalDb();
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it.each([
    { label: '단일 ALL', code: 'SINGLE', count: 1, mode: 'ALL' as const },
    { label: '2인 ALL', code: 'ALL', count: 2, mode: 'ALL' as const },
    { label: '2인 ANY', code: 'ANY', count: 2, mode: 'ANY' as const },
  ])('$label: submit/act 각 시점의 처리 가능자와 진행률 대조', async ({ code, count, mode }) => {
    const documentType = `PARITY_${code}`;
    const roleCode = `PARITY_REVIEWERS_${code}`;
    await env.admin.query(
      `UPDATE app.member SET role_code = $1 WHERE company_id = $2 AND id IN ($3, $4)`,
      [roleCode, env.seed.companyAId, env.memberBId, env.memberCId]
    );
    await seedApprovalDefinition(env, documentType, [
      {
        rule: count === 1 ? { type: 'MEMBER', member_id: env.memberBId } : { type: 'ROLE', role_code: roleCode },
        completionRule: mode,
      },
      { rule: { type: 'MEMBER', member_id: env.memberDId } },
    ]);
    const first: LegacyStep = count === 1
      ? { uid: env.memberBId, status: 'PENDING' }
      : { status: 'PENDING', mode, approvers: [
        { uid: env.memberBId, status: 'PENDING' }, { uid: env.memberCId, status: 'PENDING' },
      ] };
    const legacy: LegacyDocument = {
      status: 'IN_PROGRESS', requester_uid: env.seed.memberAId, current_step_index: 0,
      approval_line: [first, { uid: env.memberDId, status: 'PENDING' }],
    };
    const submit = await callSubmit(env, {
      document_type: documentType, document_id: crypto.randomUUID(), amount_krw: '1000',
    });
    expect(submit.status).toBe(200);
    const instanceId = submit.body.id;
    await compareWithEngine(env, instanceId, legacy);

    const firstApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE' }, env.tokenB);
    expect(firstApproval.status).toBe(200);
    expect(firstApproval.body.status).toBe('IN_PROGRESS');
    if (first.approvers) first.approvers[0].status = 'APPROVED';
    if (count === 1 || mode === 'ANY') {
      first.status = 'APPROVED';
      legacy.current_step_index = 1;
    }
    await compareWithEngine(env, instanceId, legacy);

    if (count === 2 && mode === 'ALL') {
      const secondApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE' }, env.tokenC);
      expect(secondApproval.status).toBe(200);
      expect(secondApproval.body.status).toBe('IN_PROGRESS');
      first.approvers![1].status = 'APPROVED';
      first.status = 'APPROVED';
      legacy.current_step_index = 1;
      await compareWithEngine(env, instanceId, legacy);
    }

    const finalApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE' }, env.tokenD);
    expect(finalApproval.status).toBe(200);
    expect(finalApproval.body.status).toBe('APPROVED');
    legacy.approval_line[1].status = 'APPROVED';
    legacy.status = 'APPROVED';
    await compareWithEngine(env, instanceId, legacy);
  });
});
