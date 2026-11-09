import { defineRoute } from '@/server/http/defineRoute';
import { parseId } from '@/server/engines/payroll/access';
import { readPayroll } from '@/server/engines/payroll/read';
import { hrRoute, uuid } from '@/server/hr/w4/schema';

const route = hrRoute(defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'payroll_result',
  readOnly: true,
  requireMfa: true,
  handler: async (ctx) => {
    const id = parseId(ctx.params.id);
    return readPayroll(ctx, id);
  },
}));

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const params = await context.params;
  const res = uuid.safeParse(params.id).success
    ? await route(req, context)
    : Response.json({ error: { code: 'INVALID_ID' } }, { status: 400 });
  res.headers.set('cache-control', 'private, no-store');
  return res;
}
