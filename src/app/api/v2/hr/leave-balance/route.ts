import { z } from 'zod';
import { readLeaveBalance } from '@/server/hr/leave/balance';
import { date, hrRoute, uuid } from '@/server/hr/w4/schema';
import { defineRoute } from '@/server/http/defineRoute';
import { todayKst } from '@/server/time/kstDate';

export const GET = hrRoute(
  defineRoute({
    method: 'GET',
    readOnly: true,
    successStatus: 200,
    action: 'read',
    resourceType: 'leave_ledger',
    schema: z.object({ employee_id: uuid, as_of: date.optional() }).strict(),
    handler: async (ctx) => {
      const today = todayKst();
      return readLeaveBalance(ctx.client, ctx.companyId, ctx.input.employee_id, ctx.input.as_of ?? today, today);
    },
  }),
);
