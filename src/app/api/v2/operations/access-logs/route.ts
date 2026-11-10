import { defineRoute } from '@/server/http/defineRoute';
import { queryAccessLogs } from '@/server/operations/w4/audit';
import { AccessLogQuerySchema } from '@/server/operations/w4/schemas';
import {
  toKstRangeBounds,
  validateDateRange,
  summarizeAccessLogs,
} from '@/server/operations/w4/accessLogSummary';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'access_log',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, req } = ctx;
    const url = new URL(req.url);
    const rawFrom = url.searchParams.get('from') || undefined;
    const rawTo = url.searchParams.get('to') || undefined;

    const parsed = AccessLogQuerySchema.safeParse({
      actor_id: url.searchParams.get('actor_id') || undefined,
      resource_type: url.searchParams.get('resource_type') || undefined,
      access_type: url.searchParams.get('access_type') || undefined,
      from: rawFrom,
      to: rawTo,
      limit: url.searchParams.get('limit') || undefined,
      offset: url.searchParams.get('offset') || undefined,
    });

    const options = parsed.success ? parsed.data : { limit: 50, offset: 0 };
    const bounds = toKstRangeBounds(options.from, options.to);

    const logs = await queryAccessLogs(client, companyId, {
      actorId: options.actor_id,
      resourceType: options.resource_type,
      accessType: options.access_type,
      from: bounds.from,
      to: bounds.to,
      limit: options.limit,
      offset: options.offset,
    });

    let days: any[] = [];
    let anomalies: any[] = [];

    if (rawFrom && rawTo) {
      validateDateRange(rawFrom, rawTo);
      const summary = await summarizeAccessLogs(client, companyId, rawFrom, rawTo);
      days = summary.days;
      anomalies = summary.anomalies;
    }

    return { access_logs: logs, days, anomalies };
  },
});
