import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { getOcrExtractionResult } from '@/server/sales/businessCardOcr';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'ocr_extraction_log',
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', 'OCR 작업 ID가 누락되었습니다');
    return getOcrExtractionResult(ctx.client, ctx.companyId, id);
  },
});
