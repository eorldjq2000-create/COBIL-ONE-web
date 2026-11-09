import { defineRoute } from '@/server/http/defineRoute';
import { driverCompleteSchema } from '@/server/logistics/w4/schema';
import { completeDriverDispatch } from '@/server/logistics/w4/driverAction';

export const POST = defineRoute({
  method: 'POST', action: 'update', resourceType: 'dispatch_sheet', schema: driverCompleteSchema,
  successStatus: 200, idempotencyStoreBody: false, handler: completeDriverDispatch,
});
