import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { CrmActSchema } from '@/server/sales/schema';
import { executeCrmAction } from '@/server/sales/crm';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'crm_lead',
  schema: CrmActSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', '대상 ID가 누락되었습니다');
    return executeCrmAction(ctx.client, ctx.companyId, ctx.branchId ?? null, id, ctx.input);
  },
});
