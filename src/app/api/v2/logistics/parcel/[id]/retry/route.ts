import { defineRoute } from '@/server/http/defineRoute';
import { retrySchema } from '@/server/logistics/w4/schema';
import { retryParcel } from '@/server/logistics/w4/parcel';

export const POST = defineRoute({
  method: 'POST', action: 'update', resourceType: 'parcel_issue', schema: retrySchema,
  successStatus: 202, idempotencyStoreBody: false, handler: retryParcel,
});
