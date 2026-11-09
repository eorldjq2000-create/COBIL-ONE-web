import { defineRoute } from '@/server/http/defineRoute';
import { RentalContractActSchema } from '@/server/groupware/w4/schemas';
import { actRentalContract } from '@/server/groupware/w4/rental';

export const POST = defineRoute({
  method: 'POST',
  schema: RentalContractActSchema,
  action: 'update',
  resourceType: 'rental_contract',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const contractId = params.id;
    return await actRentalContract(
      client,
      companyId,
      memberId,
      contractId,
      input
    );
  },
});
