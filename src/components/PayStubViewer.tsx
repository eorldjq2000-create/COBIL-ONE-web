"use client";

import React, { useRef } from "react";
import { PayrollSettings } from "./PayrollSettingsModal";
import { usePayStub } from "@/hooks/usePayStub";
import PayStubHeader from "./hr/PayStubHeader";
import { PayStubSheet } from "./hr/PayStubSheet";
import { updateCalculatedTaxes as calcTaxes } from "./hr/payStubTaxes";
import { isTotalOnlyPayroll } from "@/hooks/paystub/payStubEditDefaults";
import { exportPayStubToExcel } from "./hr/payStubExcelExport";
import { printPayStubContent } from "./hr/payStubPrint";
import ModalPortal from '@/components/common/ModalPortal';

interface PayStubViewerProps {
  company_code: string;
  payroll: any;
  settings: PayrollSettings;
  isOpen: boolean;
  onClose: () => void;
  companyName?: string;
  onSaved?: () => void;
  initialEditMode?: boolean;
}

export default function PayStubViewer({
  company_code,
  payroll,
  settings,
  isOpen,
  onClose,
  companyName = "우리회사",
  onSaved,
  initialEditMode = false,
}: PayStubViewerProps) {
  const printRef = useRef<HTMLDivElement>(null);

  const {
    loadingAtt,
    attError,
    isEditing,
    setIsEditing,
    editValues,
    setEditValues,
    isFive,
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
    handleSave,
  } = usePayStub({
    company_code,
    payroll,
    settings,
    isOpen,
    initialEditMode,
    onSaved,
  });

  if (!isOpen || !payroll) return null;

  const updateCalculatedTaxes = (vals: typeof editValues) => {
    return calcTaxes(vals, settings, payroll.month || payroll.pay_date, {
      taxType: payroll.tax_type ?? null,
      totalOnly: isTotalOnlyPayroll(payroll),
    });
  };

  const handlePrint = () => {
    if (!printRef.current) return;
    printPayStubContent(payroll.month, printRef.current.innerHTML);
  };

  const handleExcel = async () => {
    await exportPayStubToExcel({
      payroll,
      companyName,
      currentBase,
      currentBonus,
      currentMeals,
      currentPension,
      currentHealth,
      currentLongTermCare,
      currentEmployment,
      currentIncomeTax,
      currentLocalTax,
      currentOtherDeduction,
      currentTaxable,
      currentTotalPay,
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
      isFive,
    });
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-950 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <PayStubHeader
          isEditing={isEditing}
          setIsEditing={setIsEditing}
          handleSave={handleSave}
          handlePrint={handlePrint}
          handleExcel={handleExcel}
          onClose={onClose}
        />

        <div className="p-6 overflow-y-auto bg-gray-50">
          <PayStubSheet
            ref={printRef}
            payroll={payroll}
            companyName={companyName}
            attError={attError}
            loadingAtt={loadingAtt}
            isEditing={isEditing}
            editValues={editValues}
            setEditValues={setEditValues}
            isFive={isFive}
            currentBase={currentBase}
            currentBonus={currentBonus}
            currentMeals={currentMeals}
            currentTaxable={currentTaxable}
            currentTotalPay={currentTotalPay}
            currentPension={currentPension}
            currentHealth={currentHealth}
            currentLongTermCare={currentLongTermCare}
            currentEmployment={currentEmployment}
            currentIncomeTax={currentIncomeTax}
            currentLocalTax={currentLocalTax}
            currentOtherDeduction={currentOtherDeduction}
            currentTotalDeduction={currentTotalDeduction}
            currentNetPay={currentNetPay}
            currentWorkingDays={currentWorkingDays}
            currentTotalWorkingHours={currentTotalWorkingHours}
            currentOvertimeHours={currentOvertimeHours}
            currentExtendedHours={currentExtendedHours}
            currentNightHours={currentNightHours}
            currentHolidayHours={currentHolidayHours}
            currentHourlyWage={currentHourlyWage}
            currentDependents={currentDependents}
            handleBaseSalaryChange={handleBaseSalaryChange}
            handleHourlyWageChange={handleHourlyWageChange}
            handleHoursChange={handleHoursChange}
            updateCalculatedTaxes={updateCalculatedTaxes}
          />
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
