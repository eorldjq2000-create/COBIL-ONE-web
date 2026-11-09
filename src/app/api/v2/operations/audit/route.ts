import { defineRoute } from '@/server/http/defineRoute';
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
    });

    const options = parsed.success ? parsed.data : { limit: 50, offset: 0 };
    const events = await queryAuditEvents(client, companyId, {
      actorId: options.actor_id,
      resourceType: options.resource_type,
      action: options.action,
      from: options.from,
      to: options.to,
      limit: options.limit,
      offset: options.offset,
    });

    return { events };
  },
});
