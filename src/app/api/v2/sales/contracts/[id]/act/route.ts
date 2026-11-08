import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { ContractActSchema } from '@/server/sales/schema';
import { executeContractAction } from '@/server/sales/contract';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'sales_contract',
  schema: ContractActSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', '계약 ID가 누락되었습니다');
    return executeContractAction(ctx.client, ctx.companyId, id, ctx.input);
  },
});
