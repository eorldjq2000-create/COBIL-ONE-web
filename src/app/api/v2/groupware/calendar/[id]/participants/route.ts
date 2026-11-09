import { defineRoute } from '@/server/http/defineRoute';
import { CalendarParticipantSchema } from '@/server/groupware/w4/schemas';
import { manageCalendarParticipant } from '@/server/groupware/w4/calendar';

export const POST = defineRoute({
  method: 'POST',
  schema: CalendarParticipantSchema,
  action: 'update',
  resourceType: 'calendar_event',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const eventId = params.id;
    return await manageCalendarParticipant(
      client,
      companyId,
      memberId,
      eventId,
      input
    );
  },
});
