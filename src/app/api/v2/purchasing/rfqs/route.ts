import { defineRoute } from '@/server/http/defineRoute';
import { CreateRfqSchema } from '@/server/purchasing/schema';
import { createRfq } from '@/server/purchasing/rfq';

export const POST = defineRoute({
  method: 'POST',
  schema: CreateRfqSchema,
  action: 'create',
  resourceType: 'request_for_quote',
  successStatus: 201,
  handler: async ({ client, companyId, memberId, input }) => {
    return await createRfq(client, companyId, memberId, input);
  },
});
