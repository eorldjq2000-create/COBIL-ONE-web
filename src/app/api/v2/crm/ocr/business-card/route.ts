import { defineRoute } from '@/server/http/defineRoute';
import { BusinessCardOcrRequestSchema } from '@/server/sales/businessCardSchema';
import { processBusinessCardOcr } from '@/server/sales/businessCardOcr';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'ocr_extraction_log',
  schema: BusinessCardOcrRequestSchema,
  successStatus: 201,
  handler: async (ctx) => {
    return processBusinessCardOcr(ctx.client, ctx.companyId, ctx.branchId ?? null, ctx.memberId, ctx.input);
  },
});
