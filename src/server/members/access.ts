import type { PoolClient } from 'pg';
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { guardMemberChange } from './permissions';

export const memberAccessSchema = z.object({
  action: z.enum(['SUSPEND', 'RESUME']),
  reason: z.string().trim().min(1).max(200),
}).strict();

export type MemberAccessInput = z.infer<typeof memberAccessSchema>;

export async function setMemberAccess(
  client: PoolClient,
  companyId: string,
  actorId: string,
  rawTargetId: string,
  input: MemberAccessInput,
) {
  const g = await guardMemberChange(client, companyId, actorId, rawTargetId);
  if (
    (input.action === 'SUSPEND' && g.membershipStatus !== 'ACTIVE') ||
    (input.action === 'RESUME' && g.membershipStatus !== 'SUSPENDED')
  ) {
    throw new HttpError(409, 'INVALID_STATE', '지금 상태에서는 할 수 없는 요청입니다');
  }

  const next = input.action === 'SUSPEND' ? 'SUSPENDED' : 'ACTIVE';
  await client.query(
    `SELECT app.manage_membership('UPDATE', $1, $2, NULL, $3, NULL, $4, $5)`,
    [g.targetId, companyId, next, g.validTo, g.membershipId],
  );

  let cancelledDelegations = 0;
  if (input.action === 'SUSPEND') {
    const res = await client.query(
      `UPDATE app.approval_delegation
       SET cancelled_at = clock_timestamp(), cancelled_by = $3, cancel_reason = $4
       WHERE company_id = $1 AND (delegator_id = $2 OR delegate_id = $2)
         AND status = 'ACTIVE' AND cancelled_at IS NULL`,
      [companyId, g.targetId, actorId, `직원 접근 정지: ${input.reason}`],
    );
    cancelledDelegations = res.rowCount ?? 0;
  }

  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM app.approval_step_instance
     WHERE company_id = $1 AND assignee_id = $2 AND status = 'ACTIVE'`,
    [companyId, g.targetId],
  );

  return {
    member_id: g.targetId,
    membership_id: g.membershipId,
    status: next,
    cancelled_delegations: cancelledDelegations,
    pending_steps: rows[0]?.n ?? 0,
  };
}
