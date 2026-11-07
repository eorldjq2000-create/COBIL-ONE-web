import { defineRoute } from '@/server/http/defineRoute';
import { ActApprovalSchema } from '@/server/engines/approval/types';
import { actApproval } from '@/server/engines/approval/act';

export const POST = defineRoute({
  method: 'POST',
  schema: ActApprovalSchema,
  successStatus: 200,
  handler: actApproval,
});
