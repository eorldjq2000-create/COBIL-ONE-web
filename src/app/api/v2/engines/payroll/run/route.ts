import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { runPayroll } from '@/server/engines/payroll/run';

export const POST = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'payroll_result', successStatus: 200,
  requireMfa: true,
  schema: z.object({ payroll_run_id: z.string().uuid() }).strict(),
  handler: (ctx) => runPayroll(ctx, ctx.input.payroll_run_id),
});
