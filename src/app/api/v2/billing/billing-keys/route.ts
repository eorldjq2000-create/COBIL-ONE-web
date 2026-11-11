import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { registerBillingKey } from '@/server/billing/autopay/billingKeys';

const registerBillingKeySchema = z
  .object({
    billingKey: z.string().min(1).max(200),
  })
  .strict();

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'payment',
  schema: registerBillingKeySchema,
  successStatus: 201,
  handler: async (ctx) =>
    registerBillingKey(ctx.client, { companyId: ctx.companyId, memberId: ctx.memberId }, ctx.input),
});
