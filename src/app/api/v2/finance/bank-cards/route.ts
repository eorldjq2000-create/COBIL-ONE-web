import { financeRoute } from '@/server/finance/w4/schema';
import { bankCardsReadSchema, bankCardsSchema, manageBankCards, readBankCards } from '@/server/finance/w4/bankCards';

export const GET = financeRoute({ method: 'GET', schema: bankCardsReadSchema,
  handler: ctx => readBankCards(ctx, ctx.input.kind) });
export const POST = financeRoute({ method: 'POST', schema: bankCardsSchema, requireMfa: true,
  handler: ctx => manageBankCards(ctx, ctx.input) });
