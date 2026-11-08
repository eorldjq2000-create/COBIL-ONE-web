import { defineRoute } from '@/server/http/defineRoute';
import { parseId } from '@/server/engines/payroll/access';
import { readPayroll } from '@/server/engines/payroll/read';

const route = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'payroll_result',
  readOnly: true,
  requireMfa: true,
  handler: async (ctx) => {
    const id = parseId(ctx.params.id);
    return readPayroll(ctx, id);
  },
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  await context.params;
  const res = await route(req, context);
  res.headers.set('cache-control', 'private, no-store');
  return res;
}
