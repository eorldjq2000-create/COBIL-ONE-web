import { z } from 'zod';
import { row } from './useHrRows';

export const attendanceEventSchema = z.object({ ...row, employee_id: z.uuid(), event_type: z.string(),
  occurred_at: z.string(), source: z.string(), correction_of_id: z.uuid().nullable() });
export const attendanceDaySchema = z.object({ ...row, employee_id: z.uuid(), work_date: z.string(),
  scheduled_minutes: z.number().int(), worked_minutes: z.number().int(), overtime_minutes: z.number().int(), status: z.string() });
export const leaveSchema = z.object({ ...row, document_no: z.string(), employee_id: z.uuid(),
  leave_policy_id: z.uuid(), starts_on: z.string(), ends_on: z.string(), units: z.string(), status: z.string() });
export const policySchema = z.object({ ...row, code: z.string(), name: z.string(), valid_from: z.string(), valid_to: z.string().nullable() });
export const payrollSchema = z.object({ ...row, payroll_run_id: z.uuid(), employee_id: z.uuid(),
  attribution_month: z.string(), payment_date: z.string().nullable(),
  gross_amount_krw: z.string(), deduction_amount_krw: z.string(), net_amount_krw: z.string() });
