import { productionRoute } from '@/server/production/w4/schema';
import { completeSchema, completeProduction } from '@/server/production/w4/execution';

export const POST = productionRoute({
  method: 'POST', schema: completeSchema, handler: completeProduction,
  access: () => ({ action: 'update', resourceType: 'production_order' }),
});
