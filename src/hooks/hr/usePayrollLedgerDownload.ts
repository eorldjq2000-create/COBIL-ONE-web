import { useState, useEffect, useCallback } from "react";
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, query, where, getDocs, updateDoc, doc, serverTimestamp, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import { PayrollSettings } from "@/components/PayrollSettingsModal";
import { computeStatutoryInsurance } from "@/lib/payroll/insurancePremiums";
import { calcMonthlyIncomeTax, computeTaxablePay } from "@/lib/payroll/incomeTax";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_STAFF, DEMO_PAYROLLS } from "@/lib/demoData";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { logPiiDownload } from "@/lib/audit/accessBeacon";

export const DEFAULT_BRANCH = "본사";

interface PayrollLedgerPerson { [key: string]: any; }
interface UsePayrollLedgerDownloadParams {
  allStaff: PayrollLedgerPerson[];
  checkedBranches: string[];
  employeeAttStats: Record<string, any>;
  payrollFilterMonth: string;
  payrollSettings: Record<string, any> | null;
  payrolls: PayrollLedgerPerson[];
}

export function usePayrollLedgerDownload({
  allStaff, checkedBranches, employeeAttStats, payrollFilterMonth, payrollSettings, payrolls,
}: UsePayrollLedgerDownloadParams) {
  const handleDownloadPayrollLedger = async () => {
      const kst = new Date(new Date().getTime() + 9 * 60 * 60 * 1000);
      const targetMonth = payrollFilterMonth || kst.toISOString().slice(0, 7);
      const ledgerData: any[] = [];
      ledgerData.push([targetMonth + " 귀속 급여대장 (지점 통합)"]);
      ledgerData.push([]);
      ledgerData.push(["이름", "지점", "직종", "직급", "기본급", "성과/수당", "공제액", "실수령액", "지급상태", "비고"]);
      
      const activeStaff = allStaff.filter(s => {
        const hasSaved = payrolls.some(p => p.month === targetMonth && (p.employee_uid === s.uid || p.employee_name === (s.user_name || s.name)));
        return s.work_type !== "퇴직자" || hasSaved;
      });
  
      const rows = activeStaff.map(staff => {
        const saved = payrolls.find(p => p.month === targetMonth && (p.employee_uid === staff.uid || p.employee_name === (staff.user_name || staff.name)));
        if (saved) return saved;
  
        const pastPayrolls = payrolls.filter(p => p.employee_name === (staff.user_name || staff.name));
        const defaultBase = pastPayrolls.length > 0 ? Number(pastPayrolls[0].base_salary) : 2100000;
        const stats = employeeAttStats[staff.uid] || { overtimeHours: 0, extendedHours: 0, nightHours: 0, holidayHours: 0 };
        
        const mult = payrollSettings?.isFiveOrMore !== false ? 1.5 : 1.0;
        const nightMult = payrollSettings?.isFiveOrMore !== false ? 0.5 : 0;
        const hourlyWage = Math.floor(defaultBase / 209);
        
        const calculatedBonus = Math.floor(
          (stats.overtimeHours * hourlyWage * mult) +
          (stats.nightHours * hourlyWage * nightMult) +
          (stats.holidayHours * hourlyWage * mult)
        );
        
        const taxable = computeTaxablePay({
          baseSalary: defaultBase,
          bonus: calculatedBonus,
        });

        const {
          pension,
          health,
          longTermCare,
          employmentWorker: employment,
        } = computeStatutoryInsurance({
          insurableBase: taxable,
          payDate: targetMonth,
          settings: payrollSettings as any,
        });

        const { incomeTax, localTax } = calcMonthlyIncomeTax({
          monthlyTaxablePay: taxable,
          dependents: staff.dependents !== undefined ? Number(staff.dependents) : 1,
          children8to20: staff.children_8_20 !== undefined ? Number(staff.children_8_20) : (staff.children8to20 !== undefined ? Number(staff.children8to20) : 0),
          withholdingRate: staff.withholding_rate !== undefined ? Number(staff.withholding_rate) : (staff.withholdingRate !== undefined ? Number(staff.withholdingRate) : 100),
          payDate: targetMonth,
        });
        const totalDeduction = pension + health + longTermCare + employment + incomeTax + localTax;
  
        return {
          employee_name: staff.user_name || staff.name,
          branch: staff.branch || DEFAULT_BRANCH,
          work_type: staff.work_type || "근무자",
          rank: staff.rank || "사원",
          base_salary: defaultBase,
          bonus: calculatedBonus,
          deduction: totalDeduction,
          net_pay: taxable - totalDeduction,
          status: "UNPAID",
          memo: "미지정"
        };
      });
  
      const filteredRows = rows.filter(r => checkedBranches.includes(r.branch));
  
      filteredRows.forEach(r => {
        ledgerData.push([
          r.employee_name,
          r.branch,
          r.work_type,
          r.rank,
          r.base_salary,
          r.bonus,
          r.deduction,
          r.net_pay,
          r.status === "PAID" ? "지급완료" : "미지급",
          r.memo || ""
        ]);
      });

      const targetUids = activeStaff.map(s => s.uid).filter(Boolean).slice(0, 50);
      if (!(await logPiiDownload('dl.payroll-ledger', { ids: targetUids, count: activeStaff.length }))) return;

      const ExcelJS = await loadExcelJsEngine("excel-load-payroll");
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("급여대장");
      worksheet.addRows(ledgerData);

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "급여대장_" + targetMonth + ".xlsx";
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("급여대장 엑셀 파일이 저장되었습니다.");
    };

  return { handleDownloadPayrollLedger };
}
