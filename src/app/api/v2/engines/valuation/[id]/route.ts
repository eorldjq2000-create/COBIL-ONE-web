import { defineRoute } from '@/server/http/defineRoute';
import { readValuation } from '@/server/engines/valuation/read';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'inventory_valuation_run',
  readOnly: true,
  handler: readValuation,
});
