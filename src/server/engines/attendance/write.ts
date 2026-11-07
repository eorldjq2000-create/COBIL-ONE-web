import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { calculateLeaveDebit } from './calcLeave';
import type { DayTotals, EmployeeRow, LeaveRow } from './types';

export async function writeDay(client: PoolClient, companyId: string,
  employee: EmployeeRow, date: string, totals: DayTotals): Promise<number> {
  const values = [totals.scheduled_minutes, totals.worked_minutes, totals.late_minutes,
    totals.early_minutes, totals.overtime_minutes, totals.night_minutes, totals.holiday_minutes];
  const result = await client.query(
    `INSERT INTO app.attendance_day AS d (company_id, branch_id, employee_id, work_date,
       scheduled_minutes, worked_minutes, late_minutes, early_minutes, overtime_minutes,
       night_minutes, holiday_minutes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (company_id, employee_id, work_date) DO UPDATE SET
       scheduled_minutes = EXCLUDED.scheduled_minutes, worked_minutes = EXCLUDED.worked_minutes,
       late_minutes = EXCLUDED.late_minutes, early_minutes = EXCLUDED.early_minutes,
       overtime_minutes = EXCLUDED.overtime_minutes, night_minutes = EXCLUDED.night_minutes,
       holiday_minutes = EXCLUDED.holiday_minutes
     WHERE d.status = 'OPEN' AND d.cancelled_at IS NULL AND
       ROW(d.scheduled_minutes,d.worked_minutes,d.late_minutes,d.early_minutes,
         d.overtime_minutes,d.night_minutes,d.holiday_minutes) IS DISTINCT FROM
       ROW(EXCLUDED.scheduled_minutes,EXCLUDED.worked_minutes,EXCLUDED.late_minutes,
         EXCLUDED.early_minutes,EXCLUDED.overtime_minutes,EXCLUDED.night_minutes,EXCLUDED.holiday_minutes)
     RETURNING id`,
    [companyId, employee.branch_id, employee.id, date, ...values]
  );
  return result.rowCount ?? 0;
}

export async function writeLeave(client: PoolClient, companyId: string, leave: LeaveRow): Promise<number> {
  const units = calculateLeaveDebit(leave.units);
  const existing = await client.query(
    `SELECT employee_id, branch_id, leave_policy_id, units::text,
       to_char(event_date,'YYYY-MM-DD') AS event_date FROM app.leave_ledger
     WHERE company_id = $1 AND source_type = 'LEAVE_REQUEST' AND source_id = $2
       AND event_type = 'USE' AND reversal_of_id IS NULL FOR UPDATE`, [companyId, leave.id]
  );
  if (existing.rows.length) {
    const row = existing.rows[0];
    if (row.employee_id !== leave.employee_id || row.branch_id !== leave.branch_id ||
        row.leave_policy_id !== leave.leave_policy_id || row.units !== units || row.event_date !== leave.starts_on) {
      throw new HttpError(409, 'LEAVE_LEDGER_MISMATCH', '승인 휴가와 기존 원장이 일치하지 않습니다');
    }
    return 0;
  }
  const inserted = await client.query(
    `INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id,
       event_date, units, event_type, source_type, source_id, idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,'USE','LEAVE_REQUEST',$7,$8) RETURNING id`,
    [companyId, leave.branch_id, leave.employee_id, leave.leave_policy_id,
      leave.starts_on, units, leave.id, `attendance:leave:${leave.id}`]
  );
  return inserted.rowCount ?? 0;
}
