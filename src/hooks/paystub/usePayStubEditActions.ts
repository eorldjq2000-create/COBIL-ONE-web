import { Dispatch, SetStateAction } from 'react'
import { PayrollSettings } from '@/components/PayrollSettingsModal'
import { calculateHolidayPay } from '@/lib/hr/holidayPayCalculator'
import { updateCalculatedTaxes } from '@/components/hr/payStubTaxes'
import { PayStubEditValues, PayStubHoursField } from './types'

interface UsePayStubEditActionsOptions {
  isFive: boolean
  mult: number
  nightMult: number
  setEditValues: Dispatch<SetStateAction<PayStubEditValues>>
  settings: PayrollSettings
  payDate?: Date | string
  taxType?: string | null
  totalOnly?: boolean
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
  taxType,
  totalOnly,
}: UsePayStubEditActionsOptions) {
  const applyAllowanceAndTaxCalculation = (values: PayStubEditValues) => {
    const nextValues = {
      ...values,
      bonus: computeTotalAllowances(values, mult, nightMult, isFive),
    }
    return updateCalculatedTaxes(nextValues, settings, payDate, { taxType, totalOnly })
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
