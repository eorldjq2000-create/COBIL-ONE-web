import { defineRoute } from '@/server/http/defineRoute';
import { preparePayment } from '@/server/billing/payments/prepare';
import { preparePaymentSchema } from '@/server/billing/payments/schemas';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'payment',
  schema: preparePaymentSchema,
  successStatus: 201,
  handler: async (ctx) =>
    preparePayment(ctx.client, { companyId: ctx.companyId, memberId: ctx.memberId }, ctx.input),
});
