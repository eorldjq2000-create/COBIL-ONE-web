import { defineRoute } from '@/server/http/defineRoute';
import { executeAi } from '@/server/ai/w4/execute';
import { executeAiSchema } from '@/server/ai/w4/schemas';

export const POST = defineRoute({
  method: 'POST',
  schema: executeAiSchema,
  action: 'create',
  resourceType: 'ai_interaction',
  handler: async (ctx) => {
    const { client, companyId, memberId, branchId, input, idempotencyKey } = ctx;
    const result = await executeAi(
      client,
      companyId,
      memberId,
      input,
      idempotencyKey || `idem-${Date.now()}`,
      { branchId }
    );
    return {
      ...result,
      reply: result.content,
    };
  },
});
