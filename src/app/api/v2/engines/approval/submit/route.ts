import { defineRoute } from '@/server/http/defineRoute';
import { SubmitApprovalSchema } from '@/server/engines/approval/types';
import { submitApproval } from '@/server/engines/approval/submit';

export const POST = defineRoute({
  method: 'POST',
  schema: SubmitApprovalSchema,
  successStatus: 200,
  handler: submitApproval,
});
