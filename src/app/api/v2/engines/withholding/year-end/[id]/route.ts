import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { readWithholding } from '@/server/hr/w4/sensitiveFiles';

const detail = hrRoute(defineRoute({ method: 'GET', action: 'read', resourceType: 'year_end_settlement',
  readOnly: true, requireMfa: true, schema: z.object({}).strict(),
  handler: ctx => readWithholding(ctx, 'year-end', true) }));

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  await context.params;
  return detail(req, context);
}
