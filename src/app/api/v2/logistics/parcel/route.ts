import { defineRoute } from '@/server/http/defineRoute';
import { parcelSchema } from '@/server/logistics/w4/schema';
import { queueParcel } from '@/server/logistics/w4/parcel';

export const POST = defineRoute({
  method: 'POST', action: 'create', resourceType: 'parcel_issue', schema: parcelSchema,
  successStatus: 202, idempotencyStoreBody: false, handler: queueParcel,
});
