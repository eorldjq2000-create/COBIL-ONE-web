import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { revokeBillingKey } from '@/server/billing/autopay/billingKeys';

const revokeBillingKeySchema = z.object({}).strict();

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'payment',
  schema: revokeBillingKeySchema,
  successStatus: 200,
  handler: async (ctx) =>
    revokeBillingKey(ctx.client, { companyId: ctx.companyId, memberId: ctx.memberId }),
});
