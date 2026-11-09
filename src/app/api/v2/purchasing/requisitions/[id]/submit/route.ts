import { defineRoute } from '@/server/http/defineRoute';
import { RequisitionSubmitSchema } from '@/server/purchasing/schema';
import { submitRequisition } from '@/server/purchasing/requisition';

export const POST = defineRoute({
  method: 'POST',
  schema: RequisitionSubmitSchema,
  action: 'update',
  resourceType: 'purchase_requisition',
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    return await submitRequisition(client, companyId, memberId, params.id, input);
  },
});
