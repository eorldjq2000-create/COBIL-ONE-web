import { defineRoute } from '@/server/http/defineRoute';
import { CreateQuoteSchema } from '@/server/purchasing/schema';
import { createQuote } from '@/server/purchasing/rfq';

export const POST = defineRoute({
  method: 'POST',
  schema: CreateQuoteSchema,
  action: 'create',
  resourceType: 'supplier_quote',
  successStatus: 201,
  handler: async ({ client, companyId, memberId, params, input }) => {
    return await createQuote(client, companyId, memberId, params.id, input);
  },
});
