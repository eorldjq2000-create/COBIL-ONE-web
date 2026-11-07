import { defineRoute } from '@/server/http/defineRoute';
import { getVat } from '@/server/engines/vat/read';

const execute = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'vat_return',
  readOnly: true,
  handler: getVat,
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  await context.params;
  return execute(req, context);
}
