import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse } from '@/server/http/errors';
import { getCosting } from '@/server/engines/costing/read';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const routeHandler = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'cost_run',
  readOnly: true,
  handler: ({ client, companyId, branchId, params }) => {
    return getCosting(client, companyId, branchId ?? null, params.id);
  },
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  if (!params?.id || !UUID_REGEX.test(params.id)) {
    return formatErrorResponse(400, 'BAD_REQUEST', '유효하지 않은 식별자입니다');
  }
  return routeHandler(req, context);
}
