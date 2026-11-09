import { defineRoute } from '@/server/http/defineRoute';
import { actOnWithholding, withholdingActionsSchema } from '@/server/hr/w4/withholdingFiling';
import { hrRoute } from '@/server/hr/w4/schema';

export const POST = hrRoute(defineRoute({ method: 'POST', requireMfa: true, successStatus: 200,
  schema: withholdingActionsSchema, handler: actOnWithholding }));
