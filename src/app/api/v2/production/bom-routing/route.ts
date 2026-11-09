import { productionRoute } from '@/server/production/w4/schema';
import { bomRoutingSchema, saveBomRouting } from '@/server/production/w4/bomRouting';

export const POST = productionRoute({
  method: 'POST', schema: bomRoutingSchema, handler: saveBomRouting,
  access: (input) => ({
    action: input.action === 'approve' ? 'approve' : input.row_version ? 'update' : 'create',
    resourceType: input.action === 'save_bom' || ('kind' in input && input.kind === 'BOM') ? 'bom' : 'routing',
  }),
});
