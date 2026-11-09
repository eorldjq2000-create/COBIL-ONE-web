import { productionRoute } from '@/server/production/w4/schema';
import { ecoSchema, processEco } from '@/server/production/w4/eco';

export const POST = productionRoute({
  method: 'POST', schema: ecoSchema, handler: processEco,
  access: (input) => ({ action: input.action === 'approve' || input.action === 'apply' ? 'approve' :
    input.row_version ? 'update' : 'create', resourceType: 'engineering_change_order' }),
});
