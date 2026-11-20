import { z } from 'zod';
import { readLeaveBalance, readRequestablePolicies } from '@/server/hr/leave/balance';
import { date, hrRoute } from '@/server/hr/w4/schema';
import { findSelfEmployeeId } from '@/server/hr/w4/selfAttendance';
import { defineRoute } from '@/server/http/defineRoute';
import { todayKst } from '@/server/time/kstDate';

export const GET = hrRoute(
  defineRoute({
    method: 'GET',
    readOnly: true,
    successStatus: 200,
    schema: z.object({ as_of: date.optional() }).strict(),
    handler: async (ctx) => {
      const today = todayKst();
      const asOf = ctx.input.as_of ?? today;
      const employeeId = await findSelfEmployeeId(ctx.client, ctx.companyId, ctx.memberId);
      const balance = await readLeaveBalance(ctx.client, ctx.companyId, employeeId, asOf, today);
      return {
        ...balance,
        policies: await readRequestablePolicies(ctx.client, ctx.companyId, employeeId, asOf, balance.mode),
      };
    },
  }),
);
