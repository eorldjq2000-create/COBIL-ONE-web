import { defineRoute } from '@/server/http/defineRoute';
import { reviewSchema } from '@/server/trade/w4/schemas';
import { reviewTradeDocument } from '@/server/trade/w4/documents';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'trade_document',
  action: 'approve',
  requireMfa: true,
  schema: reviewSchema,
  successStatus: 200,
  handler: reviewTradeDocument,
});
