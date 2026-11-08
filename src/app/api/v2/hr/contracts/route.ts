import { defineRoute } from '@/server/http/defineRoute';
import { contractsSchema, saveContract } from '@/server/hr/w4/contracts';
import { hrRoute } from '@/server/hr/w4/schema';

export const POST = hrRoute(defineRoute({ method: 'POST', requireMfa: true, successStatus: 200,
  schema: contractsSchema, handler: saveContract }));
