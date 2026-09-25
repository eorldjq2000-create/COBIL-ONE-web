export interface AttendanceStats {
  workingDays: number
  totalWorkingHours: number
  overtimeHours: number
  extendedHours: number
  nightHours: number
  holidayHours: number
}

export const emptyAttendanceStats: AttendanceStats = {
  workingDays: 0,
  totalWorkingHours: 0,
  overtimeHours: 0,
  extendedHours: 0,
  nightHours: 0,
  holidayHours: 0,
}

export interface PayStubEditValues extends AttendanceStats {
  baseSalary: number
  bonus: number
  meals: number
  carAllowance: number
  childAllowance: number
  tenureAllowance: number
  otherAllowance: number
  health: number
  longTermCare: number
  pension: number
  employment: number
  incomeTax: number
  localTax: number
  otherDeduction: number
  hourlyWage: number
  dependents: number
  children8to20: number
  withholdingRate: number
}

export type PayStubHoursField =
  | 'overtimeHours'
  | 'extendedHours'
  | 'nightHours'
  | 'holidayHours'
