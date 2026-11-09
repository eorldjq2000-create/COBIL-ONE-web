import { defineRoute } from '@/server/http/defineRoute';
import { releaseSchema } from '@/server/logistics/w4/schema';
import { releaseDispatch } from '@/server/logistics/w4/dispatch';

export const POST = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'dispatch_sheet', schema: releaseSchema,
  successStatus: 200, idempotencyStoreBody: false, handler: releaseDispatch,
});
