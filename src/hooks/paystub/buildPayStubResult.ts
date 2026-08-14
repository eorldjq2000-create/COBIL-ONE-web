interface PayStubResultState { [key: string]: any; }

export function buildPayStubResult(state: PayStubResultState) {
  const { attError, attStats, currentBase, currentBonus, currentDependents, currentEmployment, currentExtendedHours, currentHealth, currentHolidayHours, currentHourlyWage, currentIncomeTax, currentLocalTax, currentLongTermCare, currentMeals, currentNetPay, currentNightHours, currentOtherDeduction, currentOvertimeHours, currentPension, currentTaxable, currentTotalDeduction, currentTotalPay, currentTotalWorkingHours, currentWorkingDays, editValues, handleBaseSalaryChange, handleHourlyWageChange, handleHoursChange, handleSave, isEditing, isFive, loadingAtt, mult, nightMult, setEditValues, setIsEditing } = state;
  return {
      loadingAtt,
      attError,
      attStats,
      isEditing,
      setIsEditing,
      editValues,
      setEditValues,
      isFive,
      mult,
      nightMult,
      currentBase,
      currentBonus,
      currentMeals,
      currentTaxable,
      currentTotalPay,
      currentPension,
      currentHealth,
      currentLongTermCare,
      currentEmployment,
      currentIncomeTax,
      currentLocalTax,
      currentOtherDeduction,
      currentTotalDeduction,
      currentNetPay,
      currentWorkingDays,
      currentTotalWorkingHours,
      currentOvertimeHours,
      currentExtendedHours,
      currentNightHours,
      currentHolidayHours,
      currentHourlyWage,
      currentDependents,
      handleBaseSalaryChange,
      handleHourlyWageChange,
      handleHoursChange,
      handleSave
    }
}
