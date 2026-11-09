import { defineRoute } from '@/server/http/defineRoute';
import { CreateDestructionJobSchema } from '@/server/destruction/w4/schemas';
import { createDestructionPlan } from '@/server/destruction/w4/plan';

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'destruction_job',
  schema: CreateDestructionJobSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, memberId, input } = ctx;
    return await createDestructionPlan(
      client,
      companyId,
      branchId ?? null,
      memberId || companyId,
      input
    );
  },
});
