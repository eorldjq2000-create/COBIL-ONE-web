import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { hrRoute, uuid } from '@/server/hr/w4/schema';
import { withdrawMyLeaveRequest } from '@/server/hr/leave/withdraw';

const route = hrRoute(defineRoute({ method: 'POST', schema: z.object({}).strict(), successStatus: 200, handler: (ctx: RouteContext) => withdrawMyLeaveRequest(ctx.client, ctx.companyId, ctx.memberId, ctx.params.id) }));

export async function POST(req: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const params = await context.params;
  if (!uuid.safeParse(params.id).success) return formatErrorResponse(404, 'NOT_FOUND', '휴가 신청을 찾을 수 없습니다');
  return route(req, context);
}
