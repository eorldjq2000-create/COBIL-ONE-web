import { defineRoute } from '@/server/http/defineRoute';
import { listSchema } from '@/server/engines/mrp/schema';
import { listRuns } from '@/server/engines/mrp/read';

export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'mrp_run', readOnly: true,
  schema: listSchema, handler: listRuns,
});
