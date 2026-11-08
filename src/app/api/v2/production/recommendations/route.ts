import { productionRoute } from '@/server/production/w4/schema';
import { recommendationSchema, applyRecommendation } from '@/server/production/w4/recommendation';

export const POST = productionRoute({
  method: 'POST', schema: recommendationSchema, handler: applyRecommendation,
  access: (input) => ({ action: input.action === 'confirm_mrp' ? 'approve' : 'update',
    resourceType: 'mrp_run' }),
});
