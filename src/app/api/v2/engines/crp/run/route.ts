import { defineRoute } from '@/server/http/defineRoute';
import { runCrp } from '@/server/engines/crp/run';
import { runSchema } from '@/server/engines/crp/schema';

export const POST = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'crp_run', schema: runSchema,
  // Do not replay company-scoped cached bodies into a different branch context.
  idempotencyStoreBody: false,
  handler: runCrp,
});
