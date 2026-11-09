import { defineRoute } from '@/server/http/defineRoute';
import { RentalContractBillSchema } from '@/server/groupware/w4/schemas';
import { billRentalContract } from '@/server/groupware/w4/rentalBilling';

export const POST = defineRoute({
  method: 'POST',
  schema: RentalContractBillSchema,
  action: 'create',
  resourceType: 'rental_billing_schedule',
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const contractId = params.id;
    return await billRentalContract(
      client,
      companyId,
      memberId,
      contractId,
      input
    );
  },
});
