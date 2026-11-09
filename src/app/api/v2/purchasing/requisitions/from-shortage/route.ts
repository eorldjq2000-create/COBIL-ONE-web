import { defineRoute } from '@/server/http/defineRoute';
import { RequisitionFromShortageSchema } from '@/server/purchasing/schema';
import { createRequisitionFromShortage } from '@/server/purchasing/shortage';

export const POST = defineRoute({
  method: 'POST',
  schema: RequisitionFromShortageSchema,
  action: 'create',
  resourceType: 'purchase_requisition',
  successStatus: 201,
  handler: async ({ client, companyId, memberId, input }) => {
    return await createRequisitionFromShortage(client, companyId, memberId, input);
  },
});
