import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse } from '@/server/http/errors';
import { runCosting } from '@/server/engines/costing/run';
import { runSchema } from '@/server/engines/costing/schema';

const execute = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'cost_run',
  schema: runSchema,
  successStatus: 201,
  handler: ({ client, companyId, branchId, input }) =>
    runCosting(client, companyId, branchId ?? null, input.month),
});

const scopeSchema = z.object({ run: z.object({
  company_id: z.string().uuid(), branch_id: z.string().uuid().nullable(),
}) });

export async function POST(req: Request) {
  const response = await execute(req);
  if (!response.ok) return response;
  // The shared idempotency store is company-wide, so cached responses need a branch check.
  const parsed = scopeSchema.safeParse(await response.clone().json());
  const company = req.headers.get('x-company-id')?.toLowerCase();
  const branch = req.headers.get('x-branch-id')?.toLowerCase() || null;
  if (!parsed.success || parsed.data.run.company_id !== company || parsed.data.run.branch_id !== branch) {
    return formatErrorResponse(409, 'COSTING_IDEMPOTENCY_SCOPE', '다른 범위에서 사용한 멱등키입니다');
  }
  return response;
}
