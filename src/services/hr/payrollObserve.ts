import { reportError } from '@/lib/logger';
import { evaluatePayrollDeductions, DeductionEvaluationResult } from '@/lib/payroll/serverDeductions';

export async function payrollObserve(
  company_code: string,
  payload: any
): Promise<DeductionEvaluationResult | null> {
  try {
    if (!payload || typeof payload !== 'object') return null;
    const result = evaluatePayrollDeductions(payload);
    if (!result) return null;

    if (result.hasMismatch) {
      const employeeId = payload.employee_uid || payload.employee_id || payload.employeeId || payload.id || null;
      const mismatchInfo = {
        company_code,
        employee_uid: employeeId,
        employee_id: employeeId,
        month: payload.month || null,
        tax_type: result.taxType,
        has_mismatch: true,
      };

      console.warn('[PAYROLL_DEDUCTION_MISMATCH]', JSON.stringify(mismatchInfo));

      reportError(
        new Error(`[PAYROLL_DEDUCTION_MISMATCH] employee:${employeeId || 'unknown'} (${payload.month || 'unknown'})`),
        {
          action: 'PAYROLL_DEDUCTION_OBSERVE',
          severity: 'WARN',
        }
      );
    }

    return result;
  } catch (err) {
    // 관찰 로직 오류가 원본 급여 저장/수정 요청을 실패시키지 않도록 삼킨다
    console.error('[PAYROLL_OBSERVE_ERROR]', err);
    return null;
  }
}
