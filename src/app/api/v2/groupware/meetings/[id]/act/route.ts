import { defineRoute } from '@/server/http/defineRoute';
import { MeetingActSchema } from '@/server/groupware/w4/schemas';
import { actMeeting } from '@/server/groupware/w4/meetings';

export const POST = defineRoute({
  method: 'POST',
  schema: MeetingActSchema,
  action: 'update',
  resourceType: 'meeting',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const meetingId = params.id;
    return await actMeeting(client, companyId, memberId, meetingId, input);
  },
});
