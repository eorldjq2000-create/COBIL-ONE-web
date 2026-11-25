import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { setMemberAccess } from '@/server/members/access';
import { resolveAccessTransition } from '@/server/members/defaultPermissions';

export const runtime = 'nodejs';

const routeAccessSchema = z.object({
  action: z.enum(['SUSPEND', 'RESUME', 'REVOKE_APPROVAL']),
  reason: z.string().trim().min(1).max(200),
}).strict();

const revokeSchema = z.object({
  reason: z.string().trim().min(1).max(200).default('승인 취소로 인한 계정 일시정지'),
}).strict();

const postHandler = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'membership',
  requireMfa: true,
  schema: routeAccessSchema,
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    const transition = resolveAccessTransition(
      input.action === 'RESUME' ? 'SUSPENDED' : 'ACTIVE',
      input.action,
    );
    const result = await setMemberAccess(client, companyId, memberId, params.memberId, {
      action: transition.apiAction,
      reason: input.reason,
    });
    return { ...result, recoverable: transition.recoverable, deleted: transition.deleted };
  },
});

const deleteHandler = defineRoute({
  method: 'DELETE',
  action: 'manage',
  resourceType: 'membership',
  requireMfa: true,
  schema: revokeSchema,
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    const transition = resolveAccessTransition('ACTIVE', 'REVOKE_APPROVAL');
    const result = await setMemberAccess(client, companyId, memberId, params.memberId, {
      action: transition.apiAction,
      reason: input.reason,
    });
    return { ...result, recoverable: transition.recoverable, deleted: transition.deleted };
  },
});

export async function POST(req: Request, { params }: { params: Promise<{ memberId: string }> }) {
  return postHandler(req, { params: await params });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ memberId: string }> }) {
  return deleteHandler(req, { params: await params });
}
