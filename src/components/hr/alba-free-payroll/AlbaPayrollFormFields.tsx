"use client";

import React from "react";
import { AlbaStaffSelectField } from "./AlbaStaffSelectField";
import { AlbaWorkingDetailsFields } from "./AlbaWorkingDetailsFields";
import { AlbaTaxAndPeriodFields } from "./AlbaTaxAndPeriodFields";

interface AlbaPayrollFormFieldsProps {
  allStaff: any[];
  employeeUid: string;
  employeeName: string;
  setEmployeeName: (val: string) => void;
  isDirectInput: boolean;
  handleStaffChange: (uid: string) => void;
  payCalcType: string;
  setPayCalcType: (val: string) => void;
  wageRate: string;
  setWageRate: (val: string) => void;
  jobStartDate: string;
  setJobStartDate: (val: string) => void;
  jobEndDate: string;
  setJobEndDate: (val: string) => void;
  workingDays: string;
  setWorkingDays: (val: string) => void;
  totalWorkingHours: string;
  setTotalWorkingHours: (val: string) => void;
  taxType: string;
  setTaxType: (val: string) => void;
  month: string;
  setMonth: (val: string) => void;
  bonus: string;
  setBonus: (val: string) => void;
}

export function AlbaPayrollFormFields({
  allStaff,
  employeeUid,
  employeeName,
  setEmployeeName,
  isDirectInput,
  handleStaffChange,
  payCalcType,
  setPayCalcType,
  wageRate,
  setWageRate,
  jobStartDate,
  setJobStartDate,
  jobEndDate,
  setJobEndDate,
  workingDays,
  setWorkingDays,
  totalWorkingHours,
  setTotalWorkingHours,
  taxType,
  setTaxType,
  month,
  setMonth,
  bonus,
  setBonus,
}: AlbaPayrollFormFieldsProps) {
  return (
    <>
      <AlbaStaffSelectField
        allStaff={allStaff}
        employeeUid={employeeUid}
        employeeName={employeeName}
        setEmployeeName={setEmployeeName}
        isDirectInput={isDirectInput}
        handleStaffChange={handleStaffChange}
      />

      <AlbaWorkingDetailsFields
        payCalcType={payCalcType}
        setPayCalcType={setPayCalcType}
        wageRate={wageRate}
        setWageRate={setWageRate}
        jobStartDate={jobStartDate}
        setJobStartDate={setJobStartDate}
        jobEndDate={jobEndDate}
        setJobEndDate={setJobEndDate}
        workingDays={workingDays}
        setWorkingDays={setWorkingDays}
        totalWorkingHours={totalWorkingHours}
        setTotalWorkingHours={setTotalWorkingHours}
      />

      <AlbaTaxAndPeriodFields
        taxType={taxType}
        setTaxType={setTaxType}
        month={month}
        setMonth={setMonth}
        bonus={bonus}
        setBonus={setBonus}
      />
    </>
  );
}
