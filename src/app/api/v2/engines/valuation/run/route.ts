import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse } from '@/server/http/errors';
import { RunSchema } from '@/server/engines/valuation/schema';
import { runValuation } from '@/server/engines/valuation/run';

const postValuation = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'inventory_valuation_run',
  schema: RunSchema,
  successStatus: 200,
  handler: runValuation,
});

export async function POST(req: Request) {
  const response = await postValuation(req);
  if (!response.ok) return response;
  // The shared idempotency store is keyed by company, not branch or route.
  // Recheck the returned scope even when defineRoute short-circuits the handler.
  const body = await response.clone().json();
  const companyId = req.headers.get('x-company-id')?.toLowerCase();
  const branchId = req.headers.get('x-branch-id')?.toLowerCase() || null;
  if (body?.run?.company_id !== companyId || body.run.branch_id !== branchId) {
    return formatErrorResponse(409, 'IDEMPOTENCY_SCOPE_CONFLICT', '다른 범위에서 사용된 멱등키입니다');
  }
  return response;
}
