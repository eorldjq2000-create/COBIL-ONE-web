import { defineRoute } from '@/server/http/defineRoute';
import { ListSchema } from '@/server/engines/valuation/schema';
import { listValuations } from '@/server/engines/valuation/read';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'inventory_valuation_run',
  readOnly: true,
  schema: ListSchema,
  handler: listValuations,
});
