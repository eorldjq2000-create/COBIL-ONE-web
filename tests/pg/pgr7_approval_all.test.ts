import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callAct, callInbox, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';
import { readApprovalState, seedApprovalDefinition } from './fixtures/pgr7_approval_scenarios';

describe('PGR7-APR: ALL 다중 승인자', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    env = await initApprovalDb();
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('ALL completion rule: 2명 모두 승인해야 다음 단계가 활성화된다', async () => {
    await env.admin.query(
      `UPDATE app.member SET role_code = 'ALL_REVIEWERS' WHERE company_id = $1 AND id IN ($2, $3)`,
      [env.seed.companyAId, env.memberBId, env.memberCId]
    );
    const { stepIds } = await seedApprovalDefinition(env, 'ALL_TWO_MEMBERS', [
      { rule: { type: 'ROLE', role_code: 'ALL_REVIEWERS' }, completionRule: 'ALL' },
      { rule: { type: 'MEMBER', member_id: env.memberDId } },
    ]);
    const submit = await callSubmit(env, {
      document_type: 'ALL_TWO_MEMBERS', document_id: crypto.randomUUID(), amount_krw: '1000',
    });
    expect(submit.status).toBe(200);
    expect(submit.body.status).toBe('IN_PROGRESS');
    const instanceId = submit.body.id;
    const initial = await readApprovalState(env, instanceId);
    const firstSteps = initial.steps.filter((step) => step.definition_step_id === stepIds[0]);
    expect(firstSteps).toHaveLength(2);
    expect(firstSteps.map((step) => step.assignee_id).sort()).toEqual([env.memberBId, env.memberCId].sort());
    expect(firstSteps.every((step) => step.status === 'ACTIVE')).toBe(true);

    const firstApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE' }, env.tokenB);
    expect(firstApproval.status).toBe(200);
    expect(firstApproval.body.status).toBe('IN_PROGRESS');
    const partial = await readApprovalState(env, instanceId);
    expect(partial.instances[0].status).toBe('IN_PROGRESS');
    expect(partial.steps.find((step) => step.assignee_id === env.memberBId)?.status).toBe('APPROVED');
    expect(partial.steps.find((step) => step.assignee_id === env.memberCId)?.status).toBe('ACTIVE');
    expect(partial.steps.find((step) => step.assignee_id === env.memberDId)?.status).toBe('WAITING');
    const waitingInbox = await callInbox(env, env.tokenD);
    expect(waitingInbox.status).toBe(200);
    expect(waitingInbox.body.rows.some((row: { instance_id: string }) => row.instance_id === instanceId)).toBe(false);

    const secondApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE' }, env.tokenC);
    expect(secondApproval.status).toBe(200);
    expect(secondApproval.body.status).toBe('IN_PROGRESS');
    const next = await readApprovalState(env, instanceId);
    expect(next.instances[0].status).toBe('IN_PROGRESS');
    expect(next.steps.filter((step) => step.definition_step_id === stepIds[0]).map((step) => step.status))
      .toEqual(['APPROVED', 'APPROVED']);
    expect(next.steps.find((step) => step.assignee_id === env.memberDId)?.status).toBe('ACTIVE');
    const activeInbox = await callInbox(env, env.tokenD);
    expect(activeInbox.status).toBe(200);
    expect(activeInbox.body.rows.some((row: { instance_id: string }) => row.instance_id === instanceId)).toBe(true);

    const finalApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE' }, env.tokenD);
    expect(finalApproval.status).toBe(200);
    expect(finalApproval.body.status).toBe('APPROVED');
    expect((await readApprovalState(env, instanceId)).instances[0].status).toBe('APPROVED');
  });
});
