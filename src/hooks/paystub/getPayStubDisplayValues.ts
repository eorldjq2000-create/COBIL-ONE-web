import { PayrollSettings } from '@/components/PayrollSettingsModal'
import { computeStatutoryInsurance } from '@/lib/payroll/insurancePremiums'
import { calcMonthlyIncomeTax, computeTaxablePay } from '@/lib/payroll/incomeTax'
import { AttendanceStats, PayStubEditValues } from './types'
import { isCalculatedPayroll } from './payStubEditDefaults'

interface GetPayStubDisplayValuesOptions {
  attStats: AttendanceStats
  editValues: PayStubEditValues
  isEditing: boolean
  payroll: any
  settings: PayrollSettings
}

export function getPayStubDisplayValues({
  attStats,
  editValues,
  isEditing,
  payroll,
  settings,
}: GetPayStubDisplayValuesOptions) {
  const currentBase = isEditing ? editValues.baseSalary : Number(payroll?.base_salary || 0)
  const currentBonus = isEditing ? editValues.bonus : Number(payroll?.bonus || 0)
  const currentMeals = isEditing ? editValues.meals : Number(payroll?.meals || 0)
  const currentCarAllowance = isEditing ? editValues.carAllowance : Number(payroll?.car_allowance || 0)
  const currentChildAllowance = isEditing ? editValues.childAllowance : Number(payroll?.child_allowance || 0)
  const currentTenureAllowance = isEditing ? editValues.tenureAllowance : Number(payroll?.tenure_allowance || 0)
  const currentOtherAllowance = isEditing ? editValues.otherAllowance : Number(payroll?.other_allowance || 0)

  const currentTaxable = computeTaxablePay({
    baseSalary: currentBase,
    bonus: currentBonus,
    meals: currentMeals,
    carAllowance: currentCarAllowance,
    childAllowance: currentChildAllowance,
    tenureAllowance: currentTenureAllowance,
    otherAllowance: currentOtherAllowance,
  })

  const currentTotalPay =
    currentBase +
    currentBonus +
    currentMeals +
    currentCarAllowance +
    currentChildAllowance +
    currentTenureAllowance +
    currentOtherAllowance

  const currentDependents = isEditing ? editValues.dependents : (payroll?.dependents !== undefined ? Number(payroll?.dependents) : 1)
  const currentChildren8to20 = isEditing
    ? editValues.children8to20
    : (payroll?.children_8_20 !== undefined
      ? Number(payroll?.children_8_20)
      : (payroll?.children8to20 !== undefined ? Number(payroll?.children8to20) : 0))
  const currentWithholdingRate = isEditing
    ? editValues.withholdingRate
    : (payroll?.withholding_rate !== undefined
      ? Number(payroll?.withholding_rate)
      : (payroll?.withholdingRate !== undefined ? Number(payroll?.withholdingRate) : 100))

  const payMonth = payroll?.month || payroll?.pay_date || new Date()

  const {
    pension: calculatedPension,
    health: calculatedHealth,
    longTermCare: calculatedLongTermCare,
    employmentWorker: calculatedEmployment,
  } = computeStatutoryInsurance({
    insurableBase: currentTaxable,
    payDate: payMonth,
    settings,
  })

  const { incomeTax: calculatedIncomeTax, localTax: calculatedLocalTax } = calcMonthlyIncomeTax({
    monthlyTaxablePay: currentTaxable,
    dependents: currentDependents,
    children8to20: currentChildren8to20,
    withholdingRate: currentWithholdingRate,
    payDate: payMonth,
  })
  const isCalculated = isCalculatedPayroll(payroll)

  const currentPension = isEditing ? editValues.pension : (payroll?.pension !== undefined ? Number(payroll.pension) : (isCalculated ? calculatedPension : 0))
  const currentHealth = isEditing ? editValues.health : (payroll?.health !== undefined ? Number(payroll.health) : (isCalculated ? calculatedHealth : 0))
  const currentLongTermCare = isEditing ? editValues.longTermCare : (payroll?.long_term_care !== undefined ? Number(payroll.long_term_care) : (isCalculated ? calculatedLongTermCare : 0))
  const currentEmployment = isEditing ? editValues.employment : (payroll?.employment !== undefined ? Number(payroll.employment) : (isCalculated ? calculatedEmployment : 0))
  const currentIncomeTax = isEditing ? editValues.incomeTax : (payroll?.income_tax !== undefined ? Number(payroll.income_tax) : (isCalculated ? calculatedIncomeTax : 0))
  const currentLocalTax = isEditing ? editValues.localTax : (payroll?.local_tax !== undefined ? Number(payroll.local_tax) : (isCalculated ? calculatedLocalTax : 0))

  const defaultTotalDeductions = calculatedPension + calculatedHealth + calculatedLongTermCare + calculatedEmployment + calculatedIncomeTax + calculatedLocalTax
  const currentOtherDeduction = isEditing
    ? editValues.otherDeduction
    : (payroll?.other_deduction !== undefined
      ? Number(payroll.other_deduction)
      : (isCalculated ? Number(payroll?.deduction || 0) - defaultTotalDeductions : Number(payroll?.deduction || 0)))
  const currentTotalDeduction = currentPension + currentHealth + currentLongTermCare + currentEmployment + currentIncomeTax + currentLocalTax + currentOtherDeduction
  const currentNetPay = currentTotalPay - currentTotalDeduction

  const currentWorkingDays = isEditing ? editValues.workingDays : (payroll?.working_days !== undefined ? Number(payroll?.working_days) : attStats.workingDays)
  const currentTotalWorkingHours = isEditing ? editValues.totalWorkingHours : (payroll?.total_working_hours !== undefined ? Number(payroll?.total_working_hours) : attStats.totalWorkingHours)
  const currentOvertimeHours = isEditing ? editValues.overtimeHours : (payroll?.overtime_hours !== undefined ? Number(payroll?.overtime_hours) : attStats.overtimeHours)
  const currentExtendedHours = isEditing ? editValues.extendedHours : (payroll?.extended_hours !== undefined ? Number(payroll?.extended_hours) : attStats.extendedHours)
  const currentNightHours = isEditing ? editValues.nightHours : (payroll?.night_hours !== undefined ? Number(payroll?.night_hours) : attStats.nightHours)
  const currentHolidayHours = isEditing ? editValues.holidayHours : (payroll?.holiday_hours !== undefined ? Number(payroll?.holiday_hours) : attStats.holidayHours)
  const currentHourlyWage = isEditing ? editValues.hourlyWage : (payroll?.hourly_wage !== undefined ? Number(payroll?.hourly_wage) : Math.floor((currentBase + currentBonus) / 209))

  return {
    currentBase,
    currentBonus,
    currentDependents,
    currentEmployment,
    currentExtendedHours,
    currentHealth,
    currentHolidayHours,
    currentHourlyWage,
    currentIncomeTax,
    currentLocalTax,
    currentLongTermCare,
    currentMeals,
    currentNetPay,
    currentNightHours,
    currentOtherDeduction,
    currentOvertimeHours,
    currentPension,
    currentTaxable,
    currentTotalDeduction,
    currentTotalPay,
    currentTotalWorkingHours,
    currentWorkingDays,
    isCalculated,
  }
}
