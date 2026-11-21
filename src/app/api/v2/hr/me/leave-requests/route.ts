import { z } from 'zod';
import { isRequestableLeaveType, normalizeLeaveType } from '@/lib/hr/leaveTypes';
import { type DocumentType, nextDocumentNo } from '@/server/db/documentNo';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { assertSubmittable } from '@/server/hr/leave/requestRules';
import { warmLeaveHolidays } from '@/server/hr/leave/holidays';
import { date, hrRoute, uuid } from '@/server/hr/w4/schema';
import { findSelfEmployeeId } from '@/server/hr/w4/selfAttendance';
import { f } from '@/server/resources/domains/hr_approval_fields';

// 본인 휴가 신청(SPEC §5 본인 신청·§7). 직원·지점·작성자는 서버 값이고 본문으로 받지 않는다(strict)
const createSchema = z.object({ leave_policy_id: uuid, starts_on: date, ends_on: date, units: f.num(10, 4) }).strict()
  .refine((v) => v.ends_on >= v.starts_on && Number(v.units) > 0);
type CreateInput = z.infer<typeof createSchema>;
const SELF_LIST_LIMIT = 50;

async function createMine(ctx: RouteContext<CreateInput>) {
  const { client, companyId, memberId, input } = ctx;
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);
  const branchId = (await client.query<{ branch_id: string | null }>(
    'SELECT branch_id FROM app.employee WHERE company_id = $1 AND id = $2', [companyId, employeeId])).rows[0].branch_id;
  const policy = (await client.query<{ code: string; valid_from: string; valid_to: string | null; branch_id: string | null }>(
    `SELECT code, to_char(valid_from, 'YYYY-MM-DD') AS valid_from, to_char(valid_to, 'YYYY-MM-DD') AS valid_to, branch_id
     FROM app.leave_policy WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`, [companyId, input.leave_policy_id])).rows[0];
  if (!policy || policy.valid_from > input.starts_on || (policy.valid_to !== null && policy.valid_to < input.ends_on) ||
      (policy.branch_id !== null && policy.branch_id !== branchId)) {
    throw new HttpError(409, 'INVALID_LEAVE_POLICY', '휴가 기간에 유효한 정책을 확인할 수 없습니다');
  }
  if (normalizeLeaveType(policy.code) !== null && !isRequestableLeaveType(policy.code)) {
    throw new HttpError(403, 'LEAVE_TYPE_NOT_REQUESTABLE', '관리자가 등록하는 휴가 유형입니다');
  }
  const documentNo = await nextDocumentNo(client, 'LR' as DocumentType, null, input.starts_on);
  const row = (await client.query(
    `INSERT INTO app.leave_request (company_id, branch_id, created_by, document_no, employee_id, leave_policy_id,
       starts_on, ends_on, units, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'SUBMITTED')
     RETURNING id, document_no, employee_id, branch_id, leave_policy_id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on,
       to_char(ends_on, 'YYYY-MM-DD') AS ends_on, units::text AS units, status`,
    [companyId, branchId, memberId, documentNo, employeeId, input.leave_policy_id, input.starts_on, input.ends_on, input.units])).rows[0];
  await assertSubmittable(client, companyId, row);
  return row;
}

async function listMine(ctx: RouteContext) {
  const employeeId = await findSelfEmployeeId(ctx.client, ctx.companyId, ctx.memberId);
  const r = await ctx.client.query(
    `SELECT id, document_no, leave_policy_id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on,
       units::text AS units, status, cancelled_at IS NOT NULL AS cancelled
     FROM app.leave_request WHERE company_id = $1 AND employee_id = $2 ORDER BY created_at DESC, id DESC LIMIT $3`,
    [ctx.companyId, employeeId, SELF_LIST_LIMIT]);
  return { rows: r.rows };
}

export const POST = hrRoute(defineRoute<CreateInput>({
  method: 'POST',
  schema: createSchema,
  successStatus: 201,
  beforeTx: async (c) => { await warmLeaveHolidays(c.input.starts_on); },
  handler: createMine,
}));
export const GET = hrRoute(defineRoute({ method: 'GET', readOnly: true, schema: z.object({}).strict(), successStatus: 200, handler: listMine }));
