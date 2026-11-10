import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { queryAuditEvents } from '@/server/operations/w4/audit';
import { AuditQuerySchema } from '@/server/operations/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'audit_event',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, req } = ctx;
    const url = new URL(req.url);
    const parsed = AuditQuerySchema.safeParse({
      actor_id: url.searchParams.get('actor_id') || undefined,
      resource_type: url.searchParams.get('resource_type') || undefined,
      action: url.searchParams.get('action') || undefined,
      from: url.searchParams.get('from') || undefined,
      to: url.searchParams.get('to') || undefined,
      limit: url.searchParams.get('limit') || undefined,
      offset: url.searchParams.get('offset') || undefined,
      branch_id: url.searchParams.get('branch_id') || undefined,
      q: url.searchParams.get('q') || undefined,
    });

    if (!parsed.success) {
      throw new HttpError(400, 'VALIDATION_ERROR', '조회 조건이 올바르지 않습니다');
    }

    const options = parsed.data;
    const events = await queryAuditEvents(client, companyId, {
      actorId: options.actor_id,
      resourceType: options.resource_type,
      action: options.action,
      from: options.from,
      to: options.to,
      limit: options.limit,
      offset: options.offset,
      branchId: options.branch_id,
      q: options.q,
    });

    return { events };
  },
});
