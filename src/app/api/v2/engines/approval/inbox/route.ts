import { defineRoute } from '@/server/http/defineRoute';
import { inboxApproval } from '@/server/engines/approval/inbox';
import { EmptyQuery } from '@/server/engines/approval/schema';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  schema: EmptyQuery,
  handler: inboxApproval,
});
