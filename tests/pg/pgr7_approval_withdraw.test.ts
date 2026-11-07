import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callAct, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';
import { readApprovalState, seedApprovalDefinition } from './fixtures/pgr7_approval_scenarios';

describe('PGR7-APR: 회수 및 멱등성', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    env = await initApprovalDb();
    await seedApprovalDefinition(env, 'WD_DOC', [
      { rule: { type: 'MEMBER', member_id: env.memberBId } },
      { rule: { type: 'MEMBER', member_id: env.memberCId } },
    ]);
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('회수: 승인 전 가능, 첫 단계 승인 후 409 CANNOT_WITHDRAW_AFTER_APPROVAL 및 DB 불변', async () => {
    const beforeApproval = await callSubmit(env, {
      document_type: 'WD_DOC', document_id: crypto.randomUUID(), amount_krw: '0',
    });
    expect(beforeApproval.status).toBe(200);
    const withdraw = await callAct(env, {
      instance_id: beforeApproval.body.id, action: 'WITHDRAW',
    }, env.tokenA);
    expect(withdraw.status).toBe(200);
    expect(withdraw.body.status).toBe('WITHDRAWN');
    const withdrawn = await readApprovalState(env, beforeApproval.body.id);
    expect(withdrawn.instances[0].status).toBe('WITHDRAWN');
    expect(withdrawn.steps.map((step) => step.status)).toEqual(['SKIPPED', 'SKIPPED']);
    expect(withdrawn.actions.filter((action) => action.action === 'WITHDRAW')).toHaveLength(1);

    const afterApproval = await callSubmit(env, {
      document_type: 'WD_DOC', document_id: crypto.randomUUID(), amount_krw: '0',
    });
    expect(afterApproval.status).toBe(200);
    const approve = await callAct(env, { instance_id: afterApproval.body.id, action: 'APPROVE' }, env.tokenB);
    expect(approve.status).toBe(200);
    expect(approve.body.status).toBe('IN_PROGRESS');
    const before = await readApprovalState(env, afterApproval.body.id);
    expect(before.instances[0].status).toBe('IN_PROGRESS');
    expect(before.steps.find((step) => step.assignee_id === env.memberBId)?.status).toBe('APPROVED');
    expect(before.steps.find((step) => step.assignee_id === env.memberCId)?.status).toBe('ACTIVE');

    const forbidden = await callAct(env, {
      instance_id: afterApproval.body.id, action: 'WITHDRAW',
    }, env.tokenA);
    expect(forbidden.status).toBe(409);
    expect(forbidden.body.error.code).toBe('CANNOT_WITHDRAW_AFTER_APPROVAL');
    expect(await readApprovalState(env, afterApproval.body.id)).toEqual(before);
  });

  it('같은 멱등 키 재요청 → 같은 응답', async () => {
    const body = { document_type: 'WD_DOC', document_id: crypto.randomUUID(), amount_krw: '0' };
    const idemKey = `idem-test-${crypto.randomUUID()}`;
    const first = await callSubmit(env, body, env.tokenA, idemKey);
    expect(first.status).toBe(200);
    const before = await readApprovalState(env, first.body.id);
    const repeated = await callSubmit(env, body, env.tokenA, idemKey);
    expect(repeated.status).toBe(200);
    expect(repeated.body).toEqual(first.body);
    expect(await readApprovalState(env, first.body.id)).toEqual(before);
  });
});
