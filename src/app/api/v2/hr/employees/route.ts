import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { employeeSchema, saveEmployee } from '@/server/hr/w4/employee';

export const POST = hrRoute(defineRoute({ method: 'POST', schema: employeeSchema,
  requireMfa: true, successStatus: 200, handler: saveEmployee }));
