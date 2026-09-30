"use client";

import React from "react";
import { X } from "lucide-react";
import { PayrollSettings, defaultPayrollSettings } from "@/components/PayrollSettingsModal";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAlbaPayrollForm } from "./alba-free-payroll/useAlbaPayrollForm";
import { AlbaPayrollFormFields } from "./alba-free-payroll/AlbaPayrollFormFields";
import { AlbaPayrollSummaryCard } from "./alba-free-payroll/AlbaPayrollSummaryCard";
import ModalPortal from "@/components/common/ModalPortal";

interface AlbaFreePayrollModalProps {
  isOpen: boolean;
  onClose: () => void;
  allStaff?: any[];
  payrollSettings?: PayrollSettings;
  onSubmit?: (data: any) => Promise<void>;
}

export default function AlbaFreePayrollModal({
  isOpen,
  onClose,
  allStaff = [],
  payrollSettings = defaultPayrollSettings,
  onSubmit = async () => {},
}: AlbaFreePayrollModalProps) {
  const { t } = useLanguage();

  const form = useAlbaPayrollForm({
    allStaff,
    payrollSettings,
    onSubmit,
    onClose,
  });

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h2 className="font-extrabold text-lg text-gray-900 dark:text-white flex items-center gap-2">
            {t("💸 알바/프리 수당 추가 등록")}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={form.handleSubmit}
          className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar"
        >
          <AlbaPayrollFormFields
            allStaff={allStaff}
            employeeUid={form.employeeUid}
            employeeName={form.employeeName}
            setEmployeeName={form.setEmployeeName}
            isDirectInput={form.isDirectInput}
            handleStaffChange={form.handleStaffChange}
            payCalcType={form.payCalcType}
            setPayCalcType={form.setPayCalcType}
            wageRate={form.wageRate}
            setWageRate={form.setWageRate}
            jobStartDate={form.jobStartDate}
            setJobStartDate={form.setJobStartDate}
            jobEndDate={form.jobEndDate}
            setJobEndDate={form.setJobEndDate}
            workingDays={form.workingDays}
            setWorkingDays={form.setWorkingDays}
            totalWorkingHours={form.totalWorkingHours}
            setTotalWorkingHours={form.setTotalWorkingHours}
            taxType={form.taxType}
            setTaxType={form.setTaxType}
            month={form.month}
            setMonth={form.setMonth}
            bonus={form.bonus}
            setBonus={form.setBonus}
          />

          <AlbaPayrollSummaryCard
            baseSalary={form.baseSalary}
            bonus={form.bonus}
            deduction={form.deduction}
            memo={form.memo}
            setMemo={form.setMemo}
            isSubmitting={form.isSubmitting}
            onClose={onClose}
          />
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
