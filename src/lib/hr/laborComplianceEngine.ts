export interface WorkHoursWeekly {
  regularHours: number; // 기본 근로 (최대 40시간)
  overtimeHours: number; // 연장 근로 (최대 12시간)
  nightHours: number;    // 야간 근로 (22:00 ~ 06:00)
  holidayHours: number;  // 휴일 근로
}

export interface Weekly52HourResult {
  totalHours: number;
  isCompliant: boolean;
  overtimeExceededHours: number;
  status: 'NORMAL' | 'WARNING' | 'VIOLATION';
  message: string;
}

export interface SeverancePayResult {
  serviceDays: number;
  serviceYears: number;
  averageDailyWage: number;
  severancePay: number; // 퇴직금
}

export interface AnnualLeaveAllowanceResult {
  unusedDays: number;
  dailyOrdinaryWage: number;
  allowanceAmount: number; // 미사용 연차수당
}

/**
 * 근로기준법 제53조 주 52시간 근로시간 준수 여부 검증 가드
 */
export function checkWeekly52Hours(hours: WorkHoursWeekly): Weekly52HourResult {
  if (![hours.regularHours, hours.overtimeHours, hours.holidayHours].every(Number.isFinite)) {
    return { totalHours: 0, isCompliant: false, overtimeExceededHours: 0, status: 'VIOLATION', message: '근무시간 입력값이 올바르지 않습니다.' };
  }
  const nonNeg = (v: number) => Math.max(0, v);
  const regularHours = nonNeg(hours.regularHours);
  const overtimeHours = nonNeg(hours.overtimeHours);
  const holidayHours = nonNeg(hours.holidayHours);
  const totalOvertime = overtimeHours + holidayHours;
  const totalHours = regularHours + totalOvertime;

  const maxWeeklyHours = 52;
  const isCompliant = totalHours <= maxWeeklyHours;
  const overtimeExceededHours = Math.max(0, totalHours - maxWeeklyHours);

  let status: 'NORMAL' | 'WARNING' | 'VIOLATION' = 'NORMAL';
  let message = '주 52시간 이내 정상 근무 상태입니다.';

  if (totalHours > 52) {
    status = 'VIOLATION';
    message = `근로기준법 제53조 위반: 총 근로시간(${totalHours}시간)이 주 52시간 한도를 ${overtimeExceededHours}시간 초과했습니다.`;
  } else if (totalHours >= 48) {
    status = 'WARNING';
    message = `연장근로 한도 임박 경고: 총 ${totalHours}시간 근무 중이며, 52시간까지 ${52 - totalHours}시간 남았습니다.`;
  }

  return {
    totalHours,
    isCompliant,
    overtimeExceededHours,
    status,
    message,
  };
}

/**
 * 근로기준법 제34조 법정 퇴직금 정산 엔진
 * 퇴직금 = 1일 평균임금 × 30일 × (재직일수 / 365)
 */
export function calculateSeverancePay(params: {
  joinDate: string;   // YYYY-MM-DD
  retireDate: string; // YYYY-MM-DD
  recent3MonthsTotalWages: number; // 직전 3개월 임금 총액
  recent3MonthsDays?: number;      // 직전 3개월 역일수 (기본 92일)
}): SeverancePayResult {
  const { joinDate, retireDate, recent3MonthsTotalWages, recent3MonthsDays = 92 } = params;

  const joinTime = new Date(joinDate).getTime();
  const retireTime = new Date(retireDate).getTime();
  const serviceDays = Math.max(0, Math.floor((retireTime - joinTime) / (1000 * 60 * 60 * 24)));
  const serviceYears = Math.round((serviceDays / 365) * 100) / 100;

  // 1년(365일) 미만 근속자는 법정 퇴직금 미발생
  if (serviceDays < 365) {
    return {
      serviceDays,
      serviceYears,
      averageDailyWage: 0,
      severancePay: 0,
    };
  }

  const averageDailyWage = Math.round(recent3MonthsTotalWages / recent3MonthsDays);
  const severancePay = Math.floor(averageDailyWage * 30 * (serviceDays / 365));

  return {
    serviceDays,
    serviceYears,
    averageDailyWage,
    severancePay,
  };
}

/**
 * 근로기준법 제60조 미사용 연차유급휴가 수당 정산 엔진
 */
export function calculateAnnualLeaveAllowance(params: {
  unusedDays: number;
  monthlyOrdinarySalary: number; // 월 통상임금
  monthlyContractHours?: number;  // 기본 209시간
}): AnnualLeaveAllowanceResult {
  const { unusedDays, monthlyOrdinarySalary, monthlyContractHours = 209 } = params;

  const hourlyOrdinaryWage = monthlyOrdinarySalary / monthlyContractHours;
  const dailyOrdinaryWage = Math.round(hourlyOrdinaryWage * 8);
  const allowanceAmount = Math.floor(dailyOrdinaryWage * unusedDays);

  return {
    unusedDays,
    dailyOrdinaryWage,
    allowanceAmount,
  };
}
