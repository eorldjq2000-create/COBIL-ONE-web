import { defineRoute } from '@/server/http/defineRoute';
import { inboxApproval } from '@/server/engines/approval/inbox';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  handler: inboxApproval,
});
