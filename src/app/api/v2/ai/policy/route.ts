import { defineRoute } from '@/server/http/defineRoute';
import { getEffectiveAiPolicy, upsertAiPolicy } from '@/server/ai/w4/policy';
import { aiPolicyCreateSchema } from '@/server/ai/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'ai_policy',
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    return (await getEffectiveAiPolicy(client, companyId)) || {
      opted_in: false,
      save_prompt: false,
      training_allowed: false,
      allowed_purposes: [],
      allowed_models: [],
    };
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'ai_policy',
  schema: aiPolicyCreateSchema,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    return await upsertAiPolicy(client, companyId, input);
  },
});
