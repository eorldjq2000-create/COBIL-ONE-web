import { defineRoute } from '@/server/http/defineRoute';
import { runSchema } from '@/server/engines/mrp/schema';
import { runMrp } from '@/server/engines/mrp/run';
import { formatErrorResponse } from '@/server/http/errors';

const execute = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'mrp_run',
  schema: runSchema, successStatus: 201, handler: runMrp,
});

export async function POST(req: Request) {
  const response = await execute(req);
  if (!response.ok) return response;
  // The shared idempotency store is company-wide. Never replay another branch's body.
  const body = await response.clone().json();
  const branch = req.headers.get('x-branch-id')?.toLowerCase() || null;
  if (!body.run || body.run.branch_id !== branch) {
    return formatErrorResponse(409, 'IDEMPOTENCY_SCOPE_CONFLICT', '다른 지점에서 사용한 요청 키입니다');
  }
  return response;
}
