import { defineRoute } from '@/server/http/defineRoute';
import { listCosting } from '@/server/engines/costing/read';
import { listSchema } from '@/server/engines/costing/schema';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'cost_run',
  schema: listSchema,
  readOnly: true,
  handler: ({ client, companyId, branchId, input }) =>
    listCosting(client, companyId, branchId ?? null, input.month),
});
