import { defineRoute } from '@/server/http/defineRoute';
import { evaluationSchema, saveEvaluation } from '@/server/hr/w4/evaluation';
import { hrRoute } from '@/server/hr/w4/schema';

export const POST = hrRoute(defineRoute({ method: 'POST', requireMfa: true, successStatus: 200,
  schema: evaluationSchema, handler: saveEvaluation }));
