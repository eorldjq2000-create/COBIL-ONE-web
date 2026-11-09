import { financeRoute } from '@/server/finance/w4/schema';
import { managePeriod, periodSchema } from '@/server/finance/w4/period';

export const POST = financeRoute({ method: 'POST', action: 'read', resourceType: 'accounting_period',
  schema: periodSchema, requireMfa: true, successStatus: 200,
  handler: ctx => managePeriod(ctx, ctx.input) });
