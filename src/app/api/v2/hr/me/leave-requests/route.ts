import { z } from 'zod';
import { type DocumentType, nextDocumentNo } from '@/server/db/documentNo';
import { defineRoute } from '@/server/http/defineRoute';
import type { RouteContext } from '@/server/http/types';
import { assertPolicyRequestable, assertRequestShape, assertSubmittable } from '@/server/hr/leave/requestRules';
import { warmLeaveHolidays } from '@/server/hr/leave/holidays';
import { date, hrRoute, uuid } from '@/server/hr/w4/schema';
import { findSelfEmployeeId } from '@/server/hr/w4/selfAttendance';
import { f } from '@/server/resources/domains/hr_approval_fields';

// 본인 휴가 신청(SPEC §5 본인 신청·§7). 직원·지점·작성자는 서버 값이고 본문으로 받지 않는다(strict) 기간·시간 모양은 handler 의 assertRequestShape 가 코드와 문구로 400(PGR165 — zod 문구는 defineRoute 가 응답에 싣지 않는다)
const createSchema = z.object({ leave_policy_id: uuid, starts_on: date, ends_on: date, units: f.num(10, 4) }).strict();
type CreateInput = z.infer<typeof createSchema>;
const SELF_LIST_LIMIT = 50;

async function createMine(ctx: RouteContext<CreateInput>) {
  const { client, companyId, memberId, input } = ctx;
  assertRequestShape(input.starts_on, input.ends_on, input.units);
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);
  const branchId = (await client.query<{ branch_id: string | null }>(
    'SELECT branch_id FROM app.employee WHERE company_id = $1 AND id = $2', [companyId, employeeId])).rows[0].branch_id;
  await assertPolicyRequestable(client, companyId,
    { leave_policy_id: input.leave_policy_id, starts_on: input.starts_on, ends_on: input.ends_on, branch_id: branchId });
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
       units::text AS units, status, cancelled_at IS NOT NULL AS cancelled,
       CASE WHEN cancelled_at IS NOT NULL THEN 'CANCELLED' WHEN status = 'CANCELLED' THEN 'WITHDRAWN' ELSE status END AS display_status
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
