import { defineRoute } from '@/server/http/defineRoute';
import { hireApplication, hireSchema } from '@/server/hr/w4/recruitingActions';
import { hrRoute } from '@/server/hr/w4/schema';

const hire = hrRoute(defineRoute({ method: 'POST', requireMfa: true, successStatus: 200,
  schema: hireSchema, handler: hireApplication }));
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  await context.params;
  return hire(req, context);
}
