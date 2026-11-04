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
      const mismatchInfo = {
        company_code,
        employee_name: payload.employee_name || payload.employeeName || null,
        month: payload.month || null,
        tax_type: result.taxType,
        expected: { incomeTax: result.expectedIncomeTax, localTax: result.expectedLocalTax },
        actual: { incomeTax: result.actualIncomeTax, localTax: result.actualLocalTax },
        diff: result.diff,
      };

      console.warn('[PAYROLL_DEDUCTION_MISMATCH]', JSON.stringify(mismatchInfo));

      reportError(
        new Error(`[PAYROLL_DEDUCTION_MISMATCH] ${mismatchInfo.employee_name || 'unknown'} (${mismatchInfo.month})`),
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
