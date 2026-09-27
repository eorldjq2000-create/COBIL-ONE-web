import { useState, useEffect } from "react";
import { toast } from "sonner";
import { PayrollSettings, defaultPayrollSettings } from "@/components/PayrollSettingsModal";
import { computeStatutoryInsurance } from "@/lib/payroll/insurancePremiums";
import { freelancerWithholding, ALBA_INSURANCE_TAX_TYPES } from "@/lib/payroll/withholding";

interface UseAlbaPayrollFormParams {
  allStaff: any[];
  payrollSettings: PayrollSettings;
  onSubmit: (data: any) => Promise<void>;
  onClose: () => void;
}

export function useAlbaPayrollForm({
  allStaff = [],
  payrollSettings = defaultPayrollSettings,
  onSubmit = async () => {},
  onClose,
}: UseAlbaPayrollFormParams) {
  const [employeeUid, setEmployeeUid] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [jobStartDate, setJobStartDate] = useState("");
  const [jobEndDate, setJobEndDate] = useState("");
  const [workingDays, setWorkingDays] = useState("");
  const [totalWorkingHours, setTotalWorkingHours] = useState("");
  const [wageRate, setWageRate] = useState("");
  const [taxType, setTaxType] = useState("FREELANCER_3_3");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [baseSalary, setBaseSalary] = useState("0");
  const [bonus, setBonus] = useState("0");
  const [deduction, setDeduction] = useState("0");
  const [memo, setMemo] = useState("");
  const [isDirectInput, setIsDirectInput] = useState(false);
  const [payCalcType, setPayCalcType] = useState("DAILY"); // 'DAILY' | 'HOURLY'
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 1. 직원 선택 시 자동 이름 설정
  const handleStaffChange = (uid: string) => {
    setEmployeeUid(uid);
    if (uid === "direct") {
      setIsDirectInput(true);
      setEmployeeName("");
    } else {
      setIsDirectInput(false);
      const staff = allStaff.find((s) => s.uid === uid);
      setEmployeeName(staff ? staff.user_name : "");
    }
  };

  // 2. 작업 기간 설정 시 근무일수 자동 계산
  useEffect(() => {
    if (jobStartDate && jobEndDate) {
      const start = new Date(jobStartDate);
      const end = new Date(jobEndDate);
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      setWorkingDays(String(diffDays));
    }
  }, [jobStartDate, jobEndDate]);

  // 3. 일당/시당/원천세 계산 로직
  useEffect(() => {
    const days = Number(workingDays || 0);
    const hours = Number(totalWorkingHours || 0);
    const rate = Number(wageRate || 0);

    let calculatedBase = 0;
    if (payCalcType === "DAILY") {
      calculatedBase = days * rate;
    } else {
      calculatedBase = hours * rate;
    }

    const totalTaxable = calculatedBase + Number(bonus || 0);

    let calculatedDeduction = 0;
    if (taxType === "FREELANCER_3_3") {
      const { incomeTax, localTax } = freelancerWithholding(totalTaxable);
      calculatedDeduction = incomeTax + localTax;
    } else if (ALBA_INSURANCE_TAX_TYPES.has(taxType)) {
      const { pension, health, longTermCare, employmentWorker } = computeStatutoryInsurance({
        insurableBase: totalTaxable,
        payDate: month,
        settings: payrollSettings,
      });
      calculatedDeduction = pension + health + longTermCare + employmentWorker;
    } else {
      calculatedDeduction = 0;
    }

    setBaseSalary(String(calculatedBase));
    setDeduction(String(calculatedDeduction));
  }, [workingDays, totalWorkingHours, wageRate, bonus, taxType, payCalcType, payrollSettings, month]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeName.trim() || !baseSalary || Number(baseSalary) <= 0) {
      toast.error("직원명과 정확한 수당 수치(금액)를 입력해주세요.");
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const isDirect = isDirectInput || employeeUid === "direct" || !employeeUid;
      const submitData: Record<string, any> = {
        employee_name: employeeName,
        month,
        base_salary: Number(baseSalary),
        bonus: Number(bonus || 0),
        deduction: Number(deduction || 0),
        memo,
        working_days: Number(workingDays || 0),
        total_working_hours: Number(totalWorkingHours || 0),
        wage_rate: Number(wageRate || 0),
        tax_type: taxType,
        start_date: jobStartDate,
        end_date: jobEndDate,
      };
      if (!isDirect) {
        submitData.employee_uid = employeeUid;
      }
      await onSubmit(submitData);
      onClose();
    } catch {
      toast.error("수당 등록에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    employeeUid,
    employeeName,
    setEmployeeName,
    jobStartDate,
    setJobStartDate,
    jobEndDate,
    setJobEndDate,
    workingDays,
    setWorkingDays,
    totalWorkingHours,
    setTotalWorkingHours,
    wageRate,
    setWageRate,
    taxType,
    setTaxType,
    month,
    setMonth,
    baseSalary,
    bonus,
    setBonus,
    deduction,
    memo,
    setMemo,
    isDirectInput,
    payCalcType,
    setPayCalcType,
    isSubmitting,
    handleStaffChange,
    handleSubmit,
  };
}
