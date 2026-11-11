import { z } from 'zod';
import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';

export const RANK_VALUES = [
  '사원',
  '주임',
  '대리',
  '과장',
  '차장',
  '팀장',
  '부장',
  '지점장',
  '이사',
] as const;

export const WORK_TYPE_VALUES = [
  '근무자',
  '퇴직자',
  '프리랜서',
  '알바',
] as const;

export const employeeProfileSchema = z
  .object({
    rank: z.enum(RANK_VALUES).optional(),
    work_type: z.enum(WORK_TYPE_VALUES).optional(),
  })
  .strict()
  .refine(
    (v) => v.rank !== undefined || v.work_type !== undefined,
    { message: 'rank 또는 work_type 중 하나 이상 지정해야 합니다' }
  );

export type EmployeeProfileInput = z.infer<typeof employeeProfileSchema>;

export async function updateEmployeeProfile(
  client: PoolClient,
  companyId: string,
  memberId: string | null | undefined,
  id: string,
  input: EmployeeProfileInput
) {
  const res = await client.query(
    `UPDATE app.employee
     SET rank = COALESCE($3, rank),
         work_type = COALESCE($4, work_type),
         updated_at = clock_timestamp(),
         updated_by = $5
     WHERE id = $1
       AND company_id = $2
       AND cancelled_at IS NULL
     RETURNING id, rank, work_type`,
    [id, companyId, input.rank ?? null, input.work_type ?? null, memberId ?? null]
  );

  if (res.rows.length === 0) {
    throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원을 찾을 수 없습니다');
  }

  return res.rows[0];
}
