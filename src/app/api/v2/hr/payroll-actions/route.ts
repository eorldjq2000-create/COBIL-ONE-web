import { defineRoute } from '@/server/http/defineRoute';
import { actOnPayroll, payrollActionsSchema } from '@/server/hr/w4/payrollActions';
import { hrRoute } from '@/server/hr/w4/schema';

export const POST = hrRoute(defineRoute({ method: 'POST', requireMfa: true, successStatus: 200,
  action: 'approve', resourceType: 'payroll_result', schema: payrollActionsSchema, handler: actOnPayroll }));
