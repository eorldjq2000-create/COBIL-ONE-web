import { defineRoute } from '@/server/http/defineRoute';
import { lcCheckSchema } from '@/server/trade/w4/schemas';
import { checkLetterOfCredit } from '@/server/trade/w4/letterOfCredit';

export const runtime = 'nodejs';
export const POST = defineRoute({
  method: 'POST',
  resourceType: 'letter_of_credit',
  action: 'read',
  requireMfa: false,
  schema: lcCheckSchema,
  successStatus: 200,
  handler: checkLetterOfCredit,
});
