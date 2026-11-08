import { defineRoute } from '@/server/http/defineRoute';
import { extractSchema } from '@/server/trade/w4/schemas';
import { extractTradeDocument } from '@/server/trade/w4/documents';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'trade_document',
  action: 'update',
  requireMfa: true,
  schema: extractSchema,
  successStatus: 200,
  handler: extractTradeDocument,
});
