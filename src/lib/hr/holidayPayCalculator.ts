/**
 * COBIL-ONE HR & Payroll Holiday Allowance Calculator
 * Compliant with Korean Labor Standards Act (근로기준법 제56조)
 */

export interface HolidayPayCalculationInput {
  baseHourlyRate: number; // 통상임금 (시급)
  workHours: number; // 근무시간 (시간)
  isHoliday: boolean; // 법정공휴일 또는 주휴일 여부
  nightHours?: number; // 야간근무시간 (22시 ~ 06시)
}

export interface HolidayPayResult {
  basePay: number; // 기본 임금
  holidayAllowance: number; // 휴일근로 가산수당 (8시간 이내 150%, 8시간 초과 200%)
  nightAllowance: number; // 야간근로 가산수당 (50%)
  totalPay: number; // 총 지급액
  multiplierText: string;
}

/**
 * Calculates Holiday Overtime Pay compliant with Article 56 of the Korean Labor Standards Act.
 * - 8시간 이내 휴일근로: 통상임금의 150% (1.5배)
 * - 8시간 초과 휴일근로: 통상임금의 200% (2.0배)
 * - 야간근로 중복 시: 추가 50% 가산 (+0.5배)
 */
export function calculateHolidayPay(input: HolidayPayCalculationInput): HolidayPayResult {
  const { baseHourlyRate, workHours, isHoliday, nightHours = 0 } = input;

  if (!isHoliday) {
    // 일반 평일 근무
    const basePay = Math.round(baseHourlyRate * workHours);
    const nightAllowance = Math.round(baseHourlyRate * nightHours * 0.5);
    return {
      basePay,
      holidayAllowance: 0,
      nightAllowance,
      totalPay: basePay + nightAllowance,
      multiplierText: '평일 기본 (100%)',
    };
  }

  // 휴일 근무 수당 연산
  const normalHolidayHours = Math.min(workHours, 8);
  const overtimeHolidayHours = Math.max(workHours - 8, 0);

  // 8시간 이내: 150% (기본 100% + 가산 50%)
  const normalHolidayPay = Math.round(baseHourlyRate * normalHolidayHours * 1.5);

  // 8시간 초과: 200% (기본 100% + 가산 100%)
  const overtimeHolidayPay = Math.round(baseHourlyRate * overtimeHolidayHours * 2.0);

  // 야간근로 추가 가산 (50%)
  const nightAllowance = Math.round(baseHourlyRate * nightHours * 0.5);

  const totalPay = normalHolidayPay + overtimeHolidayPay + nightAllowance;
  const basePay = Math.round(baseHourlyRate * workHours);
  const holidayAllowance = totalPay - basePay - nightAllowance;

  let multiplierText = '휴일 8시간 이내 (150%)';
  if (overtimeHolidayHours > 0) {
    multiplierText = `휴일 8h이내(150%) + 8h초과 ${overtimeHolidayHours}시간(200%)`;
  }
  if (nightHours > 0) {
    multiplierText += ` + 야간가산(${nightHours}h)`;
  }

  return {
    basePay,
    holidayAllowance,
    nightAllowance,
    totalPay,
    multiplierText,
  };
}
