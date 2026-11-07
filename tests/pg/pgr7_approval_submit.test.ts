import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';
import { readApprovalState, seedApprovalDefinition } from './fixtures/pgr7_approval_scenarios';

describe('PGR7-APR: 상신 입력 및 MEMBER 회사 소속', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    env = await initApprovalDb();
    await seedApprovalDefinition(env, 'REQUIRED_AMOUNT', [
      { rule: { type: 'MEMBER', member_id: env.memberBId } },
    ]);
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it.each([
    ['누락', {}],
    ['null', { amount_krw: null }],
  ])('amount_krw %s → 400 VALIDATION_ERROR 및 DB 불변', async (_label, amount) => {
    const before = await readApprovalState(env);
    const result = await callSubmit(env, {
      document_type: 'REQUIRED_AMOUNT', document_id: crypto.randomUUID(), ...amount,
    });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
    expect(await readApprovalState(env)).toEqual(before);
  });

  it.each(['0', 0])('명시한 0원(%s)과 같은 회사 MEMBER는 상신 가능', async (amount) => {
    const result = await callSubmit(env, {
      document_type: 'REQUIRED_AMOUNT', document_id: crypto.randomUUID(), amount_krw: amount,
    });
    expect(result.status).toBe(200);
    const state = await readApprovalState(env, result.body.id);
    expect(state.instances[0].status).toBe('IN_PROGRESS');
    expect(state.instances[0].condition_snapshot).toEqual({ amount_krw: '0' });
    expect(state.steps).toHaveLength(1);
    expect(state.steps[0].assignee_id).toBe(env.memberBId);
    expect(state.steps[0].status).toBe('ACTIVE');
  });

  it.each(['다른 회사', '존재하지 않음'])('MEMBER가 %s이면 400 및 부분 상신 롤백', async (kind) => {
    const invalidMemberId = kind === '다른 회사' ? env.seed.memberBId : crypto.randomUUID();
    const documentType = `INVALID_MEMBER_${kind === '다른 회사' ? 'FOREIGN' : 'MISSING'}`;
    await seedApprovalDefinition(env, documentType, [
      { rule: { type: 'MEMBER', member_id: env.memberBId } },
      { rule: { type: 'MEMBER', member_id: invalidMemberId } },
    ]);
    const before = await readApprovalState(env);
    const idemKey = `invalid-member-${crypto.randomUUID()}`;
    const result = await callSubmit(env, {
      document_type: documentType, document_id: crypto.randomUUID(), amount_krw: '1000',
    }, env.tokenA, idemKey);
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('MEMBER_NOT_FOUND');
    expect(await readApprovalState(env)).toEqual(before);
    const idempotency = await env.admin.query(
      `SELECT id FROM app.outbox_event WHERE company_id = $1 AND dedupe_key = $2`,
      [env.seed.companyAId, idemKey]
    );
    expect(idempotency.rows).toHaveLength(0);
  });
});
