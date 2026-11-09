import { defineRoute } from '@/server/http/defineRoute';
import { dispatchSchema } from '@/server/logistics/w4/schema';
import { createDispatch } from '@/server/logistics/w4/dispatch';

export const POST = defineRoute({
  method: 'POST', action: 'create', resourceType: 'dispatch_sheet', schema: dispatchSchema,
  idempotencyStoreBody: false, handler: createDispatch,
});
