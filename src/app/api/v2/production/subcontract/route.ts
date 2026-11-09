import { productionRoute } from '@/server/production/w4/schema';
import { subcontractSchema, processSubcontract } from '@/server/production/w4/subcontract';

export const POST = productionRoute({
  method: 'POST', schema: subcontractSchema, handler: processSubcontract,
  access: (input) => ({ action: input.action === 'settle' ? 'approve' :
    input.row_version ? 'update' : 'create', resourceType: 'subcontract_order' }),
});
