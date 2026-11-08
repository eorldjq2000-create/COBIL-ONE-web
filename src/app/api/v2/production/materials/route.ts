import { defineRoute } from '@/server/http/defineRoute';
import { materialSchema, recordMaterial } from '@/server/production/w4/materials';

export const POST = defineRoute({ method: 'POST', action: 'update', resourceType: 'production_material',
  schema: materialSchema, handler: recordMaterial });
