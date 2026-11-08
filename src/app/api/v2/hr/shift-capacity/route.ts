import { defineRoute } from '@/server/http/defineRoute';
import { capacityQuery, hrRoute } from '@/server/hr/w4/schema';
import { readShiftCapacity } from '@/server/hr/w4/shiftCapacity';

export const GET = hrRoute(defineRoute({
  method: 'GET', action: 'read', resourceType: 'shift_assignment', schema: capacityQuery,
  readOnly: true,
  handler: ctx => readShiftCapacity(ctx.client, { companyId: ctx.companyId,
    branchId: ctx.branchId ?? null, ...ctx.input }),
}));
