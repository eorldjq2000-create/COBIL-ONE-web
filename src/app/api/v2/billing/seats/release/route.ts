import { defineRoute } from '@/server/http/defineRoute';
import { releaseSeat } from '@/server/billing/seats';
import { releaseSeatInputSchema } from '@/server/billing/schemas';

export const POST = defineRoute({
  method: 'POST',
  requireMfa: true,
  resourceType: 'seat_assignment',
  action: 'update',
  schema: releaseSeatInputSchema,
  successStatus: 200,
  handler: async (ctx) => {
    return releaseSeat(ctx.client, ctx.companyId, ctx.input);
  },
});
