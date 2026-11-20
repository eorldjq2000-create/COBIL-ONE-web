import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { hrRoute, lockAttendance, uuid } from '@/server/hr/w4/schema';
import { findSelfEmployeeId } from '@/server/hr/w4/selfAttendance';
import { leaveRequestsResource } from '@/server/resources/domains/hr_approval_hr2';
import { buildTransition } from '@/server/resources/sql';

// 본인 철회(SPEC §5): 내 직원의 SUBMITTED 만 CANCELLED 로. 남의 것·없는 것 404, 다른 상태 409 INVALID_STATE
async function withdrawMine(ctx: RouteContext) {
  const { client, companyId, memberId } = ctx;
  const id = ctx.params.id;
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);
  await lockAttendance(client, companyId);
  const found = (await client.query<{ status: string; cancelled: boolean }>(
    `SELECT status, cancelled_at IS NOT NULL AS cancelled FROM app.leave_request
     WHERE company_id = $1 AND id = $2 AND employee_id = $3 FOR UPDATE`, [companyId, id, employeeId])).rows[0];
  if (!found) throw new HttpError(404, 'NOT_FOUND', '휴가 신청을 찾을 수 없습니다');
  if (found.status !== 'SUBMITTED' || found.cancelled) {
    throw new HttpError(409, 'INVALID_STATE', '제출 상태의 신청만 철회할 수 있습니다');
  }
  const updated = await client.query<{ id: string; status: string }>(
    buildTransition(leaveRequestsResource).text, ['CANCELLED', memberId, id, 'SUBMITTED']);
  return { id: updated.rows[0].id, status: updated.rows[0].status };
}

const route = hrRoute(defineRoute({ method: 'POST', schema: z.object({}).strict(), successStatus: 200, handler: withdrawMine }));

export async function POST(req: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const params = await context.params;
  if (!uuid.safeParse(params.id).success) return formatErrorResponse(404, 'NOT_FOUND', '휴가 신청을 찾을 수 없습니다');
  return route(req, context);
}
