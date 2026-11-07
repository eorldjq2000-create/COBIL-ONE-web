import { defineRoute } from '@/server/http/defineRoute';
import { RunVatSchema } from '@/server/engines/vat/schema';
import { runVat } from '@/server/engines/vat/run';
import { formatErrorResponse } from '@/server/http/errors';

const execute = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'vat_return',
  schema: RunVatSchema, handler: runVat,
});

export async function POST(req: Request) {
  // Check before the idempotency cache, which is shared within a company.
  if (req.headers.get('x-branch-id')) {
    return formatErrorResponse(403, 'VAT_COMPANY_SCOPE_REQUIRED', '사업장 전체 집계 권한이 필요합니다');
  }
  return execute(req);
}
