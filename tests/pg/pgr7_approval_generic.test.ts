import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callGenericPatch, callGenericTransition, callSubmit,
  closeApprovalDb, initApprovalDb, registerHrApproval,
} from './fixtures/pgr7_approval_fixtures';
import { readApprovalState, seedApprovalDefinition } from './fixtures/pgr7_approval_scenarios';

describe('PGR7-APR: 범용 상태 변경 차단', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    registerHrApproval();
    env = await initApprovalDb();
    await seedApprovalDefinition(env, 'GENERIC_DOC', [
      { rule: { type: 'MEMBER', member_id: env.memberBId } },
    ]);
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('범용 PATCH → 400 VALIDATION_ERROR, transition → 400 TRANSITION_NOT_ALLOWED, DB 불변', async () => {
    const submit = await callSubmit(env, {
      document_type: 'GENERIC_DOC', document_id: crypto.randomUUID(), amount_krw: '0',
    });
    expect(submit.status).toBe(200);
    const instanceId = submit.body.id;
    const before = await readApprovalState(env, instanceId);
    expect(before.instances[0].status).toBe('IN_PROGRESS');

    const patch = await callGenericPatch(env, instanceId, {
      row_version: Number(before.instances[0].row_version), status: 'APPROVED',
    });
    expect(patch.status).toBe(400);
    expect(patch.body.error.code).toBe('VALIDATION_ERROR');
    expect(await readApprovalState(env, instanceId)).toEqual(before);

    const transition = await callGenericTransition(env, instanceId, 'IN_PROGRESS', 'APPROVED');
    expect(transition.status).toBe(400);
    expect(transition.body.error.code).toBe('TRANSITION_NOT_ALLOWED');
    expect(await readApprovalState(env, instanceId)).toEqual(before);
  });
});
