import { defineRoute } from '@/server/http/defineRoute';
import { AwardRfqSchema } from '@/server/purchasing/schema';
import { awardRfq } from '@/server/purchasing/award';

export const POST = defineRoute({
  method: 'POST',
  schema: AwardRfqSchema,
  action: 'update',
  resourceType: 'request_for_quote',
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    return await awardRfq(client, companyId, memberId, params.id, input);
  },
});
