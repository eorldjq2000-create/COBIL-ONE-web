import { defineRoute } from '@/server/http/defineRoute';
import { MatchSchema } from '@/server/purchasing/schema';
import { matchPurchase } from '@/server/purchasing/match';

export const POST = defineRoute({
  method: 'POST',
  schema: MatchSchema,
  action: 'create',
  resourceType: 'purchase_match',
  successStatus: 201,
  handler: async ({ client, companyId, memberId, input }) => {
    return await matchPurchase(client, companyId, memberId, input);
  },
});
