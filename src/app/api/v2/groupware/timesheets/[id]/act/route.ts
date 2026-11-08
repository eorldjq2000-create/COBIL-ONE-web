import { defineRoute } from '@/server/http/defineRoute';
import { TimesheetActSchema } from '@/server/groupware/w4/schemas';
import { actTimesheet } from '@/server/groupware/w4/timesheets';

export const POST = defineRoute({
  method: 'POST',
  schema: TimesheetActSchema,
  action: 'update',
  resourceType: 'timesheet',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const timesheetId = params.id;
    return await actTimesheet(client, companyId, memberId, timesheetId, input);
  },
});
