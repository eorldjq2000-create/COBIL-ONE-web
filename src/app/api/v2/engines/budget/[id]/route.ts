import { defineRoute } from '@/server/http/defineRoute';
import { readSnapshot } from '@/server/engines/budget/snapshot';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const handler = defineRoute({
    method: 'GET',
    action: 'read',
    resourceType: 'budget_snapshot',
    readOnly: true,
    handler: ctx => readSnapshot(ctx.client, ctx.companyId, id),
  });
  return handler(req, context);
}
