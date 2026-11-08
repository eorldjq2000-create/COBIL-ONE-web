import { defineRoute } from '@/server/http/defineRoute';
import { bomRoutingSchema, saveBomRouting } from '@/server/production/w4/bomRouting';

export const POST = defineRoute({
  method: 'POST', schema: bomRoutingSchema, handler: saveBomRouting,
});
