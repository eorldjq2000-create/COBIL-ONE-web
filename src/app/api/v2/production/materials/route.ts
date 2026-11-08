import { productionRoute } from '@/server/production/w4/schema';
import { materialSchema, recordMaterial } from '@/server/production/w4/materials';

export const POST = productionRoute({ method: 'POST', schema: materialSchema, handler: recordMaterial,
  access: () => ({ action: 'update', resourceType: 'production_material' }),
});
