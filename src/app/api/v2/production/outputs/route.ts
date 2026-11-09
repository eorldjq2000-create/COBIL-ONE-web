import { productionRoute } from '@/server/production/w4/schema';
import { outputSchema, recordOutput } from '@/server/production/w4/output';

export const POST = productionRoute({
  method: 'POST', schema: outputSchema, handler: recordOutput,
  access: () => ({ action: 'update', resourceType: 'production_output' }),
});
