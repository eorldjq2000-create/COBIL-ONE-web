/**
 * 3.3% 사업소득세 (원천징수) 및 알바 4대보험 세금 유형 정의
 */

import {
  DEFAULT_FREELANCER_TAX_RATE,
  DEFAULT_LOCAL_TAX_RATE,
} from './statutoryRates';

export const ALBA_INSURANCE_TAX_TYPES = new Set(['FOUR_INSURANCES', 'PART_TIME_EMPLOYMENT']);

export function freelancerWithholding(totalPay: number): { incomeTax: number; localTax: number } {
  if (!totalPay || !Number.isFinite(totalPay) || totalPay <= 0) {
    return { incomeTax: 0, localTax: 0 };
  }

  // 소득세: 지급액의 3% (10원 미만 절사)
  const incomeTax = Math.floor((totalPay * DEFAULT_FREELANCER_TAX_RATE) / 10) * 10;
  // 지방소득세: 소득세의 10% (10원 미만 절사)
  const localTax = Math.floor((incomeTax * DEFAULT_LOCAL_TAX_RATE) / 10) * 10;

  return { incomeTax, localTax };
}
