import { defineRoute } from '@/server/http/defineRoute';
import { confirmPayment } from '@/server/billing/payments/confirm';
import { verifyPaymentSchema } from '@/server/billing/payments/schemas';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'payment',
  schema: verifyPaymentSchema,
  successStatus: 200,
  handler: async (ctx) => confirmPayment(ctx.client, ctx.companyId, ctx.input.paymentId),
});
