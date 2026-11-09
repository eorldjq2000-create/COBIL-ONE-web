import { defineRoute } from '@/server/http/defineRoute';
import { allocateSchema } from '@/server/trade/w4/schemas';
import { allocateLandedCost } from '@/server/trade/w4/landedCost';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'import_shipment',
  action: 'update',
  requireMfa: true,
  schema: allocateSchema,
  successStatus: 200,
  handler: allocateLandedCost,
});
