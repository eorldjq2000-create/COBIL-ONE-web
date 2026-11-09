import { defineRoute } from '@/server/http/defineRoute';
import { RentalContractDepositSchema } from '@/server/groupware/w4/schemas';
import { depositRentalContract } from '@/server/groupware/w4/rentalBilling';

export const POST = defineRoute({
  method: 'POST',
  schema: RentalContractDepositSchema,
  action: 'create',
  resourceType: 'rental_deposit',
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const contractId = params.id;
    return await depositRentalContract(
      client,
      companyId,
      memberId,
      contractId,
      input
    );
  },
});
