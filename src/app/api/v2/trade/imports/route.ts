import { defineRoute } from '@/server/http/defineRoute';
import { importSchema } from '@/server/trade/w4/schemas';
import { createImport } from '@/server/trade/w4/imports';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'import_shipment',
  action: 'create',
  requireMfa: false,
  schema: importSchema,
  successStatus: 201,
  handler: createImport,
});
