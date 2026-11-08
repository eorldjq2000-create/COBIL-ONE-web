import { defineRoute } from '@/server/http/defineRoute';
import { actOnInsurance, insuranceSchema } from '@/server/hr/w4/insuranceFiling';
import { hrRoute } from '@/server/hr/w4/schema';

export const POST = hrRoute(defineRoute({ method: 'POST', requireMfa: true, successStatus: 200,
  schema: insuranceSchema, handler: actOnInsurance }));
