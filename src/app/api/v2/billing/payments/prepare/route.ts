import { defineRoute } from '@/server/http/defineRoute';
import { preparePayment } from '@/server/billing/payments/prepare';
import { preparePaymentSchema } from '@/server/billing/payments/schemas';
import { assertCouponRateLimit } from '@/server/billing/coupons/couponRateLimit';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'payment',
  schema: preparePaymentSchema,
  successStatus: 201,
  handler: async (ctx) => {
    await assertCouponRateLimit(ctx);
    return preparePayment(ctx.client, { companyId: ctx.companyId, memberId: ctx.memberId }, ctx.input);
  },
});
