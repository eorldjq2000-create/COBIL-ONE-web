import { defineRoute } from '@/server/http/defineRoute';
import { downloadApplication, downloadQuery } from '@/server/hr/w4/sensitiveFiles';
import { hrRoute } from '@/server/hr/w4/schema';

const download = hrRoute(defineRoute({ method: 'GET', requireMfa: true,
  schema: downloadQuery, handler: downloadApplication }));
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  await context.params;
  return download(req, context);
}
