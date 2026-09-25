import { Dispatch, SetStateAction } from 'react'
import { PayrollSettings } from '@/components/PayrollSettingsModal'
import { calculateHolidayPay } from '@/lib/hr/holidayPayCalculator'
import { getStatutoryRates } from '@/lib/payroll/statutoryRates'
import { calcMonthlyIncomeTax, computeTaxablePay } from '@/lib/payroll/incomeTax'
import { PayStubEditValues, PayStubHoursField } from './types'

interface UsePayStubEditActionsOptions {
  isFive: boolean
  mult: number
  nightMult: number
  setEditValues: Dispatch<SetStateAction<PayStubEditValues>>
  settings: PayrollSettings
  payDate?: Date | string
}

function updateCalculatedTaxes(values: PayStubEditValues, settings: PayrollSettings, payDate?: Date | string): PayStubEditValues {
  const taxable = computeTaxablePay(values)
  const rates = getStatutoryRates(payDate || new Date())
  const pensionRate = (settings?.nationalPension !== undefined && settings?.nationalPension !== null) ? settings.nationalPension : (rates.pensionRate * 100)
  const healthRate = (settings?.healthInsurance !== undefined && settings?.healthInsurance !== null) ? settings.healthInsurance : (rates.healthRate * 100)
  const longTermCareRate = (settings?.longTermCare !== undefined && settings?.longTermCare !== null) ? settings.longTermCare : (rates.longTermCareRate * 100)
  const employmentRate = (settings?.employmentInsurance !== undefined && settings?.employmentInsurance !== null) ? settings.employmentInsurance : (rates.employmentRate * 100)

  const pension = Math.floor(taxable * (pensionRate / 100) / 10) * 10
  const health = Math.floor(taxable * (healthRate / 100) / 10) * 10
  const longTermCare = Math.floor(health * (longTermCareRate / 100) / 10) * 10
  const employment = Math.floor(taxable * (employmentRate / 100) / 10) * 10

  const { incomeTax, localTax } = calcMonthlyIncomeTax({
    monthlyTaxablePay: taxable,
    dependents: values.dependents,
    children8to20: values.children8to20,
    withholdingRate: values.withholdingRate,
    payDate: payDate || new Date(),
  })

  return { ...values, pension, health, longTermCare, employment, incomeTax, localTax }
}

function computeTotalAllowances(
  values: PayStubEditValues,
  mult: number,
  nightMult: number,
  isFive: boolean
) {
  const overtimePay = values.overtimeHours * values.hourlyWage * mult
  const extendedPay = 0
  const nightPay = values.nightHours * values.hourlyWage * nightMult

  let holidayPay = 0
  if (values.holidayHours > 0) {
    if (isFive) {
      holidayPay = calculateHolidayPay({
        baseHourlyRate: values.hourlyWage,
        workHours: values.holidayHours,
        isHoliday: true,
        nightHours: 0,
      }).totalPay
    } else {
      holidayPay = values.holidayHours * values.hourlyWage
    }
  }

  return Math.round(overtimePay + extendedPay + nightPay + holidayPay)
}

export function usePayStubEditActions({
  isFive,
  mult,
  nightMult,
  setEditValues,
  settings,
  payDate,
}: UsePayStubEditActionsOptions) {
  const applyAllowanceAndTaxCalculation = (values: PayStubEditValues) => {
    const nextValues = {
      ...values,
      bonus: computeTotalAllowances(values, mult, nightMult, isFive),
    }
    return updateCalculatedTaxes(nextValues, settings, payDate)
  }

  const handleBaseSalaryChange = (value: number) => {
    setEditValues(previous => {
      const nextValues = {
        ...previous,
        baseSalary: value,
        hourlyWage: Math.floor(value / 209),
      }
      return applyAllowanceAndTaxCalculation(nextValues)
    })
  }

  const handleHourlyWageChange = (value: number) => {
    setEditValues(previous =>
      applyAllowanceAndTaxCalculation({ ...previous, hourlyWage: value })
    )
  }

  const handleHoursChange = (field: PayStubHoursField, value: number) => {
    setEditValues(previous =>
      applyAllowanceAndTaxCalculation({ ...previous, [field]: value })
    )
  }

  return { handleBaseSalaryChange, handleHourlyWageChange, handleHoursChange }
}
