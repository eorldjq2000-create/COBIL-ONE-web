"use client"

import { PayrollSettings } from '@/components/PayrollSettingsModal'
import { useApiClient } from '@/lib/apiClient'
import { buildPayStubResult } from './paystub/buildPayStubResult'
import { getPayStubDisplayValues } from './paystub/getPayStubDisplayValues'
import { isTotalOnlyPayroll } from './paystub/payStubEditDefaults'
import { usePayStubAttendance } from './paystub/usePayStubAttendance'
import { usePayStubEditActions } from './paystub/usePayStubEditActions'
import { usePayStubEditState } from './paystub/usePayStubEditState'
import { usePayStubSaveAction } from './paystub/usePayStubSaveAction'

interface UsePayStubProps {
  company_code: string
  payroll: any
  settings: PayrollSettings
  isOpen: boolean
  initialEditMode?: boolean
  onSaved?: () => void
}

export function usePayStub({
  company_code,
  payroll,
  settings,
  isOpen,
  initialEditMode = false,
  onSaved,
}: UsePayStubProps) {
  const apiFetch = useApiClient()
  const { attError, attStats, loadingAtt } = usePayStubAttendance({ company_code, isOpen, payroll })
  const { editValues, isEditing, setEditValues, setIsEditing } = usePayStubEditState({
    attStats,
    initialEditMode,
    isOpen,
    payroll,
    settings,
  })
  const isFive = settings.isFiveOrMore !== false
  const mult = isFive ? 1.5 : 1.0
  const nightMult = isFive ? 0.5 : 0
  const { handleBaseSalaryChange, handleHourlyWageChange, handleHoursChange } = usePayStubEditActions({
    isFive,
    mult,
    nightMult,
    setEditValues,
    settings,
    payDate: payroll?.month || payroll?.pay_date,
    taxType: payroll?.tax_type ?? null,
    totalOnly: isTotalOnlyPayroll(payroll),
  })
  const displayValues = getPayStubDisplayValues({ attStats, editValues, isEditing, payroll, settings })
  const { handleSave } = usePayStubSaveAction({
    apiFetch,
    currentNetPay: displayValues.currentNetPay,
    currentTotalDeduction: displayValues.currentTotalDeduction,
    editValues,
    isCalculated: displayValues.isCalculated,
    onSaved,
    payroll,
    setIsEditing,
  })

  return buildPayStubResult({
    attError,
    attStats,
    ...displayValues,
    editValues,
    handleBaseSalaryChange,
    handleHourlyWageChange,
    handleHoursChange,
    handleSave,
    isEditing,
    isFive,
    loadingAtt,
    mult,
    nightMult,
    setEditValues,
    setIsEditing,
  })
}
