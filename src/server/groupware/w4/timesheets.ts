import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { TimesheetActInput } from './types';

export async function actTimesheet(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  timesheetId: string,
  input: TimesheetActInput
) {
  const tsRes = await client.query(
    `SELECT t.id, t.member_id, t.project_id, t.project_task_id,
            t.work_date, t.minutes, t.status,
            p.status AS project_status, p.starts_on AS proj_starts, p.ends_on AS proj_ends
     FROM app.timesheet t
     LEFT JOIN app.project p ON p.id = t.project_id AND p.company_id = t.company_id
     WHERE t.id = $1::uuid AND t.company_id = $2::uuid
     FOR UPDATE OF t`,
    [timesheetId, companyId]
  );

  if (tsRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '공수 전표(timesheet)를 찾을 수 없습니다');
  }

  const ts = tsRes.rows[0];

  // 1. 공통 비즈니스 제약 검증
  if (ts.project_id && ts.project_status) {
    if (ts.project_status === 'COMPLETED' || ts.project_status === 'CANCELLED') {
      throw new HttpError(
        409,
        'CONFLICT',
        '종료되거나 취소된 프로젝트의 공수는 처리할 수 없습니다'
      );
    }
    if (
      (ts.proj_starts && ts.work_date < ts.proj_starts) ||
      (ts.proj_ends && ts.work_date > ts.proj_ends)
    ) {
      throw new HttpError(
        400,
        'BAD_REQUEST',
        '프로젝트 수행 기간 밖의 날짜에는 공수를 처리할 수 없습니다'
      );
    }
  }

  if (ts.project_task_id) {
    const taskRes = await client.query(
      `SELECT project_id FROM app.project_task
       WHERE id = $1::uuid AND company_id = $2::uuid`,
      [ts.project_task_id, companyId]
    );
    if (taskRes.rows.length > 0 && taskRes.rows[0].project_id !== ts.project_id) {
      throw new HttpError(
        400,
        'BAD_REQUEST',
        '타 프로젝트의 하위 태스크와 연결된 공수입니다'
      );
    }
  }

  if (input.action === 'SUBMIT') {
    if (ts.status !== 'DRAFT') {
      throw new HttpError(409, 'CONFLICT', '작성(DRAFT) 상태의 공수만 제출할 수 있습니다');
    }
    const res = await client.query(
      `UPDATE app.timesheet SET status = 'SUBMITTED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [timesheetId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'APPROVE') {
    if (ts.status !== 'SUBMITTED') {
      throw new HttpError(409, 'CONFLICT', '제출(SUBMITTED) 상태의 공수만 승인할 수 있습니다');
    }
    const res = await client.query(
      `UPDATE app.timesheet SET status = 'APPROVED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [timesheetId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'REJECT') {
    if (ts.status !== 'SUBMITTED') {
      throw new HttpError(409, 'CONFLICT', '제출(SUBMITTED) 상태의 공수만 반려할 수 있습니다');
    }
    const res = await client.query(
      `UPDATE app.timesheet SET status = 'REJECTED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [timesheetId, companyId]
    );
    return res.rows[0];
  }

  if (input.action === 'ADJUST') {
    if (ts.status !== 'APPROVED') {
      throw new HttpError(409, 'CONFLICT', '승인(APPROVED)된 공수만 정정(ADJUST)할 수 있습니다');
    }
    if (!input.minutes || input.minutes <= 0) {
      throw new HttpError(400, 'BAD_REQUEST', '정정할 공수는 0보다 커야 합니다 (음수 공수 거부)');
    }
    // 공수 정정은 제자리 UPDATE 금지 — SUBMITTED로 되돌려 재승인 유도
    const res = await client.query(
      `UPDATE app.timesheet
       SET minutes = $1, status = 'SUBMITTED', updated_at = clock_timestamp()
       WHERE id = $2::uuid AND company_id = $3::uuid RETURNING *`,
      [input.minutes, timesheetId, companyId]
    );
    return res.rows[0];
  }

  throw new HttpError(400, 'BAD_REQUEST', '지원하지 않는 공수 액션입니다');
}
