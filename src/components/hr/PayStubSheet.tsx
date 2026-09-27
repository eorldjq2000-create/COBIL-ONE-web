"use client";

import React, { forwardRef } from "react";
import { AlertCircle } from "lucide-react";
import PayStubDetailTable from "./PayStubDetailTable";
import PayStubAttendanceTable from "./PayStubAttendanceTable";
import { PayStubCalculationTable } from "./PayStubCalculationTable";
import { useLanguage } from "@/contexts/LanguageContext";

interface PayStubSheetProps {
  payroll: any;
  companyName: string;
  attError: string | null;
  loadingAtt: boolean;
  isEditing: boolean;
  editValues: any;
  setEditValues: any;
  isFive: boolean;
  currentBase: number;
  currentBonus: number;
  currentMeals: number;
  currentTaxable: number;
  currentTotalPay: number;
  currentPension: number;
  currentHealth: number;
  currentLongTermCare: number;
  currentEmployment: number;
  currentIncomeTax: number;
  currentLocalTax: number;
  currentOtherDeduction: number;
  currentTotalDeduction: number;
  currentNetPay: number;
  currentWorkingDays: number;
  currentTotalWorkingHours: number;
  currentOvertimeHours: number;
  currentExtendedHours: number;
  currentNightHours: number;
  currentHolidayHours: number;
  currentHourlyWage: number;
  currentDependents: number;
  handleBaseSalaryChange: (val: number) => void;
  handleHourlyWageChange: (val: number) => void;
  handleHoursChange: (field: string, val: number) => void;
  updateCalculatedTaxes: (vals: any) => any;
}

export const PayStubSheet = forwardRef<HTMLDivElement, PayStubSheetProps>(
  function PayStubSheet(props, ref) {
    const { t } = useLanguage();
    const {
      payroll,
      companyName,
      attError,
      loadingAtt,
      isEditing,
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
      updateCalculatedTaxes,
    } = props;

    const formatDate = (monthStr: string) => {
      if (!monthStr || !monthStr.includes("-")) return monthStr;
      const [y, m] = monthStr.split("-");
      return `${y}년 ${m}월`;
    };

    return (
      <div ref={ref} className="bg-white p-8 border shadow-sm max-w-[800px] mx-auto text-black relative">
        {attError && !isEditing && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-red-50 text-red-600 px-4 py-2 rounded shadow border border-red-200 flex items-center gap-2 text-sm z-10 w-max max-w-[90%]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{attError}</span>
          </div>
        )}

        {isEditing && (
          <div className="mb-4 bg-yellow-50 text-yellow-800 p-3 rounded-lg border border-yellow-200 flex items-center gap-2 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 text-yellow-600 shrink-0" />
            {t("근무일수, 근무시간, 통상시급 등을 바꾸면 상단 지급/공제 금액 및 실지급액이 자동 계산되어 반응합니다.")}
          </div>
        )}

        <h1 className="text-3xl font-bold text-center mb-1">{t("급여명세서")}</h1>
        <p className="text-center text-lg font-bold text-neutral-700 dark:text-neutral-300 mb-3">
          {formatDate(payroll.month)}
        </p>
        <p className="text-center text-gray-500 mb-6">
          {payroll.start_date && payroll.end_date
            ? `작업 기간: ${payroll.start_date} ~ ${payroll.end_date}`
            : `${payroll.month.split("-")[0]}년 ${payroll.month.split("-")[1]}월 귀속`}
        </p>

        <div className="flex justify-between items-end mb-4 font-medium">
          <div>
            {t("성명:")}
            <span className="font-bold">{payroll.employee_name}</span> {t("님")}
          </div>
          <div>
            {t("회사명:")}
            <span className="font-bold">{companyName}</span>
          </div>
        </div>

        {/* 지급 / 공제 내역 표 */}
        <PayStubDetailTable
          isEditing={isEditing}
          editValues={editValues}
          setEditValues={setEditValues}
          handleBaseSalaryChange={handleBaseSalaryChange}
          currentBase={currentBase}
          currentBonus={currentBonus}
          currentMeals={currentMeals}
          currentPension={currentPension}
          currentHealth={currentHealth}
          currentLongTermCare={currentLongTermCare}
          currentEmployment={currentEmployment}
          currentIncomeTax={currentIncomeTax}
          currentLocalTax={currentLocalTax}
          currentOtherDeduction={currentOtherDeduction}
          currentTaxable={currentTaxable}
          currentTotalPay={currentTotalPay}
          currentTotalDeduction={currentTotalDeduction}
          currentNetPay={currentNetPay}
          updateCalculatedTaxes={updateCalculatedTaxes}
        />

        {/* 근태 및 근로시간 표 */}
        {loadingAtt && !isEditing ? (
          <div className="text-center p-4 text-sm text-gray-500">{t("근태 기록 분석 중...")}</div>
        ) : (
          <PayStubAttendanceTable
            isEditing={isEditing}
            editValues={editValues}
            setEditValues={setEditValues}
            handleHoursChange={handleHoursChange}
            handleHourlyWageChange={handleHourlyWageChange}
            currentWorkingDays={currentWorkingDays}
            currentTotalWorkingHours={currentTotalWorkingHours}
            currentOvertimeHours={currentOvertimeHours}
            currentExtendedHours={currentExtendedHours}
            currentNightHours={currentNightHours}
            currentHolidayHours={currentHolidayHours}
            currentHourlyWage={currentHourlyWage}
            currentDependents={currentDependents}
            updateCalculatedTaxes={updateCalculatedTaxes}
          />
        )}

        {/* 법정 계산 산출식 기준 정보 표 */}
        <PayStubCalculationTable isFive={isFive} />
      </div>
    );
  }
);
