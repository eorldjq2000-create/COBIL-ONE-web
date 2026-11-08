import { defineRoute } from '@/server/http/defineRoute';
import { customsSchema } from '@/server/trade/w4/schemas';
import { clearCustoms } from '@/server/trade/w4/imports';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'import_shipment',
  action: 'update',
  requireMfa: false,
  schema: customsSchema,
  successStatus: 200,
  handler: clearCustoms,
});
