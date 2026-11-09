import { defineRoute } from '@/server/http/defineRoute';
import { assignSeat } from '@/server/billing/seats';
import { assignSeatInputSchema } from '@/server/billing/schemas';

export const POST = defineRoute({
  method: 'POST',
  requireMfa: true,
  resourceType: 'seat_assignment',
  action: 'create',
  schema: assignSeatInputSchema,
  successStatus: 201,
  handler: async (ctx) => {
    return assignSeat(ctx.client, ctx.companyId, ctx.input);
  },
});
