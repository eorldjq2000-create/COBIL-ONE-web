import { useRef } from 'react';
import { toast } from 'sonner';

interface UsePayStubSaveActionParams { [key: string]: any; }

export function usePayStubSaveAction(params: UsePayStubSaveActionParams) {
  const { apiFetch, currentNetPay, currentTotalDeduction, editValues, isCalculated, onSaved, payroll, setIsEditing } = params;
  const idempotencyKeyRef = useRef<{ key: string; fingerprint: string } | null>(null);

  const handleSave = async () => {
      try {
        const toInt = (val: any) => Math.floor(Number(val) || 0);
        const grossFields = [
          editValues?.baseSalary ?? payroll?.base_salary,
          editValues?.bonus ?? payroll?.bonus,
          editValues?.meals ?? payroll?.meals,
          editValues?.carAllowance ?? payroll?.car_allowance,
          editValues?.childAllowance ?? payroll?.child_allowance,
          editValues?.tenureAllowance ?? payroll?.tenure_allowance,
          editValues?.otherAllowance ?? payroll?.other_allowance,
        ];
        const grossAmount = grossFields.reduce((sum, v) => sum + toInt(v), 0);
        const empUid = payroll?.employee_uid || '';
        const empName = typeof payroll?.employee_name === 'string' ? payroll.employee_name.trim() : '';
        const month = typeof payroll?.month === 'string' ? payroll.month.trim() : '';
        const currentFingerprint = `${empUid}_${empName}_${month}_${grossAmount}`;
        if (!idempotencyKeyRef.current || idempotencyKeyRef.current.fingerprint !== currentFingerprint) {
          idempotencyKeyRef.current = {
            key: crypto.randomUUID(),
            fingerprint: currentFingerprint,
          };
        }
        const idempotencyKey = idempotencyKeyRef.current.key;

        const isCalculated = payroll?.id.startsWith('calc-') || payroll.isCalculated
        if (isCalculated) {
          // 가상으로 계산된 명세서를 실제 문서로 최실 저장 — 기존 POST 사용
          const res = await apiFetch('/api/hr/payroll', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify({
              employee_uid: payroll?.employee_uid || '',
              employee_name: payroll?.employee_name,
              base_salary: editValues.baseSalary,
              bonus: editValues.bonus,
              meals: editValues.meals,
              car_allowance: editValues.carAllowance,
              child_allowance: editValues.childAllowance,
              tenure_allowance: editValues.tenureAllowance,
              other_allowance: editValues.otherAllowance,
              health: editValues.health,
              long_term_care: editValues.longTermCare,
              pension: editValues.pension,
              employment: editValues.employment,
              income_tax: editValues.incomeTax,
              local_tax: editValues.localTax,
              other_deduction: editValues.otherDeduction,
              deduction: currentTotalDeduction,
              net_pay: currentNetPay,
              working_days: editValues.workingDays,
              total_working_hours: editValues.totalWorkingHours,
              overtime_hours: editValues.overtimeHours,
              extended_hours: editValues.extendedHours,
              night_hours: editValues.nightHours,
              holiday_hours: editValues.holidayHours,
              hourly_wage: editValues.hourlyWage,
              dependents: editValues.dependents,
              children_8_20: editValues.children8to20,
              withholding_rate: editValues.withholdingRate,
              month: payroll?.month,
              work_type: payroll?.work_type || '근무자',
              rank: payroll.rank || '사원',
              branch: payroll.branch || '본사',
              status: 'UNPAID',
            }),
          })
          if (!res.ok) {
            const data = await res.json().catch(() => ({}))
            throw new Error(data.error || '저장 실패')
          }
        } else {
          // 이미 있는 명세서 수정 — PUT 사용
          const res = await apiFetch('/api/hr/payroll', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify({
              payrollId: payroll?.id,
              base_salary: editValues.baseSalary,
              bonus: editValues.bonus,
              meals: editValues.meals,
              car_allowance: editValues.carAllowance,
              child_allowance: editValues.childAllowance,
              tenure_allowance: editValues.tenureAllowance,
              other_allowance: editValues.otherAllowance,
              health: editValues.health,
              long_term_care: editValues.longTermCare,
              pension: editValues.pension,
              employment: editValues.employment,
              income_tax: editValues.incomeTax,
              local_tax: editValues.localTax,
              other_deduction: editValues.otherDeduction,
              deduction: currentTotalDeduction,
              net_pay: currentNetPay,
              working_days: editValues.workingDays,
              total_working_hours: editValues.totalWorkingHours,
              overtime_hours: editValues.overtimeHours,
              extended_hours: editValues.extendedHours,
              night_hours: editValues.nightHours,
              holiday_hours: editValues.holidayHours,
              hourly_wage: editValues.hourlyWage,
              dependents: editValues.dependents,
              children_8_20: editValues.children8to20,
              withholding_rate: editValues.withholdingRate,
            }),
          })
          if (!res.ok) {
            const data = await res.json().catch(() => ({}))
            throw new Error(data.error || '저장 실패')
          }
        }
        idempotencyKeyRef.current = null;
        toast.success("명세서 내용이 직접 수정되어 저장되었습니다.")
        setIsEditing(false)
        if (onSaved) onSaved()
      } catch (err: any) {
        console.error(err)
        toast.error("저장 실패: " + err.message)
      }
    }

  return { handleSave };
}
