import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { adjustLeave, leaveAdjustInput } from '@/server/hr/leave/adjust';

export const POST = hrRoute(defineRoute({
  method: 'POST', action: 'create', resourceType: 'leave_ledger', schema: leaveAdjustInput, successStatus: 201,
  handler: (ctx) => adjustLeave(ctx.client, ctx.companyId, ctx.memberId, ctx.input),
}));
