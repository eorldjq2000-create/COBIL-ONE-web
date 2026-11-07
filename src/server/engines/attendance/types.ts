export interface AttendanceEvent {
  id: string;
  event_type: string;
  occurred_at: string;
  correction_of_id?: string | null;
  cancelled_at?: unknown;
}

export interface Shift {
  start_time: string;
  end_time: string;
  break_minutes: number;
  is_holiday: boolean;
}

export interface DayInput {
  work_date: string;
  shift?: Shift;
  events: AttendanceEvent[];
}

export interface DayTotals {
  scheduled_minutes: number;
  worked_minutes: number;
  late_minutes: number;
  early_minutes: number;
  overtime_minutes: number;
  night_minutes: number;
  holiday_minutes: number;
}

export interface EmployeeRow {
  id: string;
  branch_id: string | null;
}

export interface ShiftRow extends Shift {
  employee_id: string;
  work_date: string;
  branch_id: string | null;
}

export interface EventRow extends AttendanceEvent {
  employee_id: string;
  branch_id: string | null;
}

export interface LeaveRow {
  id: string;
  employee_id: string;
  branch_id: string | null;
  leave_policy_id: string;
  starts_on: string;
  ends_on: string;
  units: string;
}
