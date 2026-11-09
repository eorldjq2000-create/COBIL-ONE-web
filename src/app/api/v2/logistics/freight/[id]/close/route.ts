import { defineRoute } from '@/server/http/defineRoute';
import { freightCloseSchema } from '@/server/logistics/w4/schema';
import { closeFreight } from '@/server/logistics/w4/freight';

export const POST = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'freight_cost', schema: freightCloseSchema,
  successStatus: 200, idempotencyStoreBody: false, handler: closeFreight,
});
