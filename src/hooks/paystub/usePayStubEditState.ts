import { useEffect, useState } from 'react'
import { PayrollSettings, defaultPayrollSettings } from '@/components/PayrollSettingsModal'
import { getStatutoryRates } from '@/lib/payroll/statutoryRates'
import { calcMonthlyIncomeTax, computeTaxablePay } from '@/lib/payroll/incomeTax'
import { AttendanceStats, PayStubEditValues } from './types'

interface UsePayStubEditStateOptions {
  attStats: AttendanceStats
  initialEditMode: boolean
  isOpen: boolean
  payroll: any
  settings: PayrollSettings
}

const emptyEditValues: PayStubEditValues = {
  baseSalary: 0,
  bonus: 0,
  meals: 0,
  carAllowance: 0,
  childAllowance: 0,
  tenureAllowance: 0,
  otherAllowance: 0,
  health: 0,
  longTermCare: 0,
  pension: 0,
  employment: 0,
  incomeTax: 0,
  localTax: 0,
  otherDeduction: 0,
  workingDays: 0,
  totalWorkingHours: 0,
  overtimeHours: 0,
  extendedHours: 0,
  nightHours: 0,
  holidayHours: 0,
  hourlyWage: 0,
  dependents: 1,
  children8to20: 0,
  withholdingRate: 100,
}

export function usePayStubEditState({
  attStats,
  initialEditMode,
  isOpen,
  payroll,
  settings,
}: UsePayStubEditStateOptions) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValues, setEditValues] = useState<PayStubEditValues>(emptyEditValues)

  useEffect(() => {
    if (!isOpen || !payroll) return

    const baseAndBonus = Number(payroll?.base_salary || 0) + Number(payroll?.bonus || 0)
    const safeSettings = settings || defaultPayrollSettings
    const payMonth = payroll?.month || payroll?.pay_date || new Date()
    const rates = getStatutoryRates(payMonth)
    const defaultPensionRate = rates.pensionRate * 100
    const defaultHealthRate = rates.healthRate * 100
    const defaultLongTermCareRate = rates.longTermCareRate * 100
    const defaultEmploymentRate = rates.employmentRate * 100

    const initialDependents = payroll?.dependents !== undefined ? Number(payroll?.dependents) : 1
    const initialChildren8to20 = payroll?.children_8_20 !== undefined ? Number(payroll?.children_8_20) : (payroll?.children8to20 !== undefined ? Number(payroll?.children8to20) : 0)
    const initialWithholdingRate = payroll?.withholding_rate !== undefined ? Number(payroll?.withholding_rate) : (payroll?.withholdingRate !== undefined ? Number(payroll?.withholdingRate) : 100)

    const defaultPension = Math.floor(baseAndBonus * ((safeSettings.nationalPension || defaultPensionRate) / 100) / 10) * 10
    const defaultHealth = Math.floor(baseAndBonus * ((safeSettings.healthInsurance || defaultHealthRate) / 100) / 10) * 10
    const defaultLongTermCare = Math.floor(defaultHealth * ((safeSettings.longTermCare || defaultLongTermCareRate) / 100) / 10) * 10
    const defaultEmployment = Math.floor(baseAndBonus * ((safeSettings.employmentInsurance || defaultEmploymentRate) / 100) / 10) * 10

    const initialTaxablePay = computeTaxablePay({
      baseSalary: Number(payroll?.base_salary || 0),
      bonus: Number(payroll?.bonus || 0),
      meals: Number(payroll?.meals || 0),
      carAllowance: Number(payroll?.car_allowance || 0),
      childAllowance: Number(payroll?.child_allowance || 0),
      tenureAllowance: Number(payroll?.tenure_allowance || 0),
      otherAllowance: Number(payroll?.other_allowance || 0),
    })

    const { incomeTax: defaultIncomeTax, localTax: defaultLocalTax } = calcMonthlyIncomeTax({
      monthlyTaxablePay: initialTaxablePay,
      dependents: initialDependents,
      children8to20: initialChildren8to20,
      withholdingRate: initialWithholdingRate,
      payDate: payMonth,
    })

    const calculatedDefaultDeductions =
      defaultPension + defaultHealth + defaultLongTermCare + defaultEmployment + defaultIncomeTax + defaultLocalTax
    const savedDeduction = Number(payroll?.deduction || 0)
    const defaultOtherDeduction = savedDeduction - calculatedDefaultDeductions
    const defaultHourlyWage = Math.floor(baseAndBonus / 209)

    setEditValues({
      baseSalary: payroll?.base_salary !== undefined ? Number(payroll?.base_salary) : 0,
      bonus: payroll?.bonus !== undefined ? Number(payroll?.bonus) : 0,
      meals: payroll?.meals !== undefined ? Number(payroll?.meals) : 0,
      carAllowance: payroll?.car_allowance !== undefined ? Number(payroll?.car_allowance) : 0,
      childAllowance: payroll?.child_allowance !== undefined ? Number(payroll?.child_allowance) : 0,
      tenureAllowance: payroll?.tenure_allowance !== undefined ? Number(payroll?.tenure_allowance) : 0,
      otherAllowance: payroll?.other_allowance !== undefined ? Number(payroll?.other_allowance) : 0,
      health: payroll?.health !== undefined ? Number(payroll?.health) : defaultHealth,
      longTermCare: payroll?.long_term_care !== undefined ? Number(payroll?.long_term_care) : defaultLongTermCare,
      pension: payroll?.pension !== undefined ? Number(payroll?.pension) : defaultPension,
      employment: payroll?.employment !== undefined ? Number(payroll?.employment) : defaultEmployment,
      incomeTax: payroll?.income_tax !== undefined ? Number(payroll?.income_tax) : defaultIncomeTax,
      localTax: payroll?.local_tax !== undefined ? Number(payroll?.local_tax) : defaultLocalTax,
      otherDeduction: payroll?.other_deduction !== undefined ? Number(payroll?.other_deduction) : defaultOtherDeduction,
      workingDays: payroll?.working_days !== undefined ? Number(payroll?.working_days) : attStats.workingDays,
      totalWorkingHours: payroll?.total_working_hours !== undefined ? Number(payroll?.total_working_hours) : attStats.totalWorkingHours,
      overtimeHours: payroll?.overtime_hours !== undefined ? Number(payroll?.overtime_hours) : attStats.overtimeHours,
      extendedHours: payroll?.extended_hours !== undefined ? Number(payroll?.extended_hours) : attStats.extendedHours,
      nightHours: payroll?.night_hours !== undefined ? Number(payroll?.night_hours) : attStats.nightHours,
      holidayHours: payroll?.holiday_hours !== undefined ? Number(payroll?.holiday_hours) : attStats.holidayHours,
      hourlyWage: payroll?.hourly_wage !== undefined ? Number(payroll?.hourly_wage) : defaultHourlyWage,
      dependents: initialDependents,
      children8to20: initialChildren8to20,
      withholdingRate: initialWithholdingRate,
    })
    setIsEditing(initialEditMode)
  }, [isOpen, payroll, attStats, settings, initialEditMode])

  return { editValues, isEditing, setEditValues, setIsEditing }
}
