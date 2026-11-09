import { defineRoute } from '@/server/http/defineRoute';
import { settleSchema } from '@/server/trade/w4/schemas';
import { settleForeignCurrency } from '@/server/trade/w4/foreignSettlement';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'import_shipment',
  action: 'approve',
  requireMfa: true,
  schema: settleSchema,
  successStatus: 200,
  handler: settleForeignCurrency,
});
