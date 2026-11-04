import { PayrollTestVector, StatutoryCitations } from './types';

const CITATIONS_2026_H1: StatutoryCitations = {
  pension: '2026년 국민연금 4.75% (상한 6,370,000원 / 하한 400,000원 보건복지부 고시)',
  health: '2026년 국민건강보험 3.595% (보건복지부 고시)',
  care: '2026년 노인장기요양보험 13.14% (건강보험료의 13.14%, 보건복지부 고시)',
  employment: '2026년 고용보험 실업급여 근로자 부담분 0.9% (고용노동부 고시)',
  incomeTax: '국세청 근로소득 간이세액표 (2024.2.29 개정 소득세법 시행령 별표2)',
};

const CITATIONS_2025_H1: StatutoryCitations = {
  pension: '2025 H1 국민연금 4.5% (상한 6,170,000원 / 하한 390,000원)',
  health: '2025 H1 국민건강보험 3.545%', care: '2025 H1 장기요양보험 12.95%',
  employment: '2025년 고용보험 0.9%', incomeTax: '국세청 간이세액표 2024.2.29 판',
};

const CITATIONS_FREELANCER: StatutoryCitations = {
  pension: '해당 없음 (사업소득자 4대보험 원천징수 제외)',
  health: '해당 없음', care: '해당 없음', employment: '해당 없음',
  incomeTax: '소득세법 제127조 제1항 제3호 및 제129조 제1항 제3호 (사업소득 3% + 지방소득세 0.3%)',
};

const CITATIONS_DAILY: StatutoryCitations = {
  pension: '국민연금법 시행령 제2조 (월 8일 이상 근로 시 사업장가입자 전환 검토)',
  health: '국민건강보험법 시행령 제9조', care: '노인장기요양보험법',
  employment: '고용보험법 (일용근로자 고용보험 0.9% 부과)',
  incomeTax: '소득세법 제47조 제2항 및 제129조 제1항 제1호 다목 (1일 15만원 공제 후 2.7% 원천징수)',
};

export const payrollVectorsPart2: PayrollTestVector[] = [
  {
    id: 'VEC-PAY-11',
    description: '고소득자 1,200만 (1,000만 초과 소득세법 별표2 초과 산식 적용)',
    workerType: 'REGULAR', payDate: '2026-06-25', grossSalary: 12000000,
    components: { baseSalary: 11800000, meals: 200000 }, dependents: 1, children8to20: 0,
    citations: { ...CITATIONS_2026_H1, incomeTax: '1,000만~1,400만: 1,000만 세액 + (X-10M)*98%*35% + 25,000' },
    expected: { taxablePay: 11800000, nonTaxablePay: 200000, pension: 302570, health: 424210, longTermCare: 55740, employment: 106200, incomeTax: 2149800, localTax: 214980, totalDeduction: 3253500, netPay: 8746500 },
  },
  {
    id: 'VEC-PAY-12',
    description: '국민연금 하한선 적용 (월 30만 원, 하한 40만 원 의제 부과 플래그)',
    workerType: 'REGULAR', payDate: '2026-02-15', grossSalary: 300000,
    components: { baseSalary: 300000 }, dependents: 1, children8to20: 0, applyPensionFloor: true,
    citations: { ...CITATIONS_2026_H1, pension: '2026 H1 국민연금 하한액 400,000원 기준 부과' },
    expected: { taxablePay: 300000, nonTaxablePay: 0, pension: 19000, health: 10780, longTermCare: 1410, employment: 2700, incomeTax: 0, localTax: 0, totalDeduction: 33890, netPay: 266110 },
  },
  {
    id: 'VEC-PAY-13',
    description: '알바 단기 근로 국민연금 하한선 미적용 기본 모드 (실제 급여 비례)',
    workerType: 'REGULAR', payDate: '2026-02-15', grossSalary: 300000,
    components: { baseSalary: 300000 }, dependents: 1, children8to20: 0, applyPensionFloor: false,
    citations: { ...CITATIONS_2026_H1, pension: '국민연금 실제 과세급여 비례 4.75% (알바 과다공제 방지 모드)' },
    expected: { taxablePay: 300000, nonTaxablePay: 0, pension: 14250, health: 10780, longTermCare: 1410, employment: 2700, incomeTax: 0, localTax: 0, totalDeduction: 29140, netPay: 270860 },
  },
  {
    id: 'VEC-PAY-14',
    description: '2026 H2 국민연금 상한액 개정 반영 (6,590,000원 상한액 적용)',
    workerType: 'REGULAR', payDate: '2026-07-15', grossSalary: 7000000,
    components: { baseSalary: 7000000 }, dependents: 1, children8to20: 0,
    citations: { ...CITATIONS_2026_H1, pension: '2026 H2 국민연금 상한액 6,590,000원 / 하한 410,000원 고시' },
    expected: { taxablePay: 7000000, nonTaxablePay: 0, pension: 313020, health: 251650, longTermCare: 33060, employment: 63000, incomeTax: 732700, localTax: 73270, totalDeduction: 1466700, netPay: 5533300 },
  },
  {
    id: 'VEC-PAY-15',
    description: '과거 기준월 2025 H1 요율 적용 (연금 4.5%, 건보 3.545%, 장기요양 12.95%)',
    workerType: 'REGULAR', payDate: '2025-05-15', grossSalary: 4000000,
    components: { baseSalary: 3800000, meals: 200000 }, dependents: 1, children8to20: 0,
    citations: CITATIONS_2025_H1,
    expected: { taxablePay: 3800000, nonTaxablePay: 200000, pension: 171000, health: 134710, longTermCare: 17440, employment: 34200, incomeTax: 169260, localTax: 16920, totalDeduction: 543530, netPay: 3456470 },
  },
  {
    id: 'VEC-PAY-16',
    description: '식대 20만 + 자가운전보조금 20만 지급 (비과세 증빙 검토 대상)',
    workerType: 'REGULAR', payDate: '2026-02-15', grossSalary: 3400000,
    components: { baseSalary: 3000000, meals: 200000, carAllowance: 200000 }, dependents: 1, children8to20: 0,
    citations: CITATIONS_2026_H1,
    expected: { taxablePay: 3200000, nonTaxablePay: 200000, pension: 152000, health: 115040, longTermCare: 15110, employment: 28800, incomeTax: 91460, localTax: 9140, totalDeduction: 411550, netPay: 2988450 },
    needsCpaReview: true,
    cpaReviewReason: '자가운전보조금(20만원) 비과세 증빙 구비 여부에 따른 과세/비과세 판정 세무사 확인 필요',
  },
  {
    id: 'VEC-PAY-17',
    description: '원천징수 비율 80% 선택 (근로소득세 80% 감액 징수)',
    workerType: 'REGULAR', payDate: '2026-02-15', grossSalary: 3000000,
    components: { baseSalary: 3000000 }, dependents: 1, children8to20: 0, withholdingRate: 80,
    citations: { ...CITATIONS_2026_H1, incomeTax: '소득세법 제134조 제2항 원천징수세액 맞춤형 80% 선택' },
    expected: { taxablePay: 3000000, nonTaxablePay: 0, pension: 142500, health: 107850, longTermCare: 14170, employment: 27000, incomeTax: 59480, localTax: 5940, totalDeduction: 356940, netPay: 2643060 },
  },
  {
    id: 'VEC-PAY-18',
    description: '원천징수 비율 120% 선택 (근로소득세 120% 증액 징수)',
    workerType: 'REGULAR', payDate: '2026-02-15', grossSalary: 3000000,
    components: { baseSalary: 3000000 }, dependents: 1, children8to20: 0, withholdingRate: 120,
    citations: { ...CITATIONS_2026_H1, incomeTax: '소득세법 제134조 제2항 원천징수세액 맞춤형 120% 선택' },
    expected: { taxablePay: 3000000, nonTaxablePay: 0, pension: 142500, health: 107850, longTermCare: 14170, employment: 27000, incomeTax: 89220, localTax: 8920, totalDeduction: 389660, netPay: 2610340 },
  },
  {
    id: 'VEC-PAY-19',
    description: '3.3% 프리랜서 사업소득 건별 지급 1,000,000원',
    workerType: 'FREELANCER_3_3', payDate: '2026-02-15', grossSalary: 1000000,
    components: { baseSalary: 1000000 }, dependents: 1, children8to20: 0,
    citations: CITATIONS_FREELANCER,
    expected: { taxablePay: 1000000, nonTaxablePay: 0, pension: 0, health: 0, longTermCare: 0, employment: 0, incomeTax: 30000, localTax: 3000, totalDeduction: 33000, netPay: 967000 },
  },
  {
    id: 'VEC-PAY-20',
    description: '3.3% 프리랜서 월 자문료 3,300,000원 정기 지급',
    workerType: 'FREELANCER_3_3', payDate: '2026-02-15', grossSalary: 3300000,
    components: { baseSalary: 3300000 }, dependents: 1, children8to20: 0,
    citations: CITATIONS_FREELANCER,
    expected: { taxablePay: 3300000, nonTaxablePay: 0, pension: 0, health: 0, longTermCare: 0, employment: 0, incomeTax: 99000, localTax: 9900, totalDeduction: 108900, netPay: 3191100 },
  },
  {
    id: 'VEC-PAY-21',
    description: '일용근로자 기본 일당 150,000원 10일 근무 (1일 15만원 비과세 한도 내)',
    workerType: 'DAILY', payDate: '2026-02-15', grossSalary: 1500000,
    components: { baseSalary: 1500000 }, dependents: 1, children8to20: 0,
    citations: CITATIONS_DAILY,
    expected: { taxablePay: 1500000, nonTaxablePay: 0, pension: 0, health: 0, longTermCare: 0, employment: 13500, incomeTax: 0, localTax: 0, totalDeduction: 13500, netPay: 1486500 },
    needsCpaReview: true,
    cpaReviewReason: '일용직 15만 비과세 세액 0원 및 월 8일 이상 근무 시 국민/건강 사업장가입 전환 세무/노무 확인 필요',
  },
  {
    id: 'VEC-PAY-22',
    description: '일용근로자 고액 일당 250,000원 10일 근무 (일당 15만원 초과분 원천징수)',
    workerType: 'DAILY', payDate: '2026-02-15', grossSalary: 2500000,
    components: { baseSalary: 2500000 }, dependents: 1, children8to20: 0,
    citations: CITATIONS_DAILY,
    expected: { taxablePay: 2500000, nonTaxablePay: 0, pension: 0, health: 0, longTermCare: 0, employment: 22500, incomeTax: 27000, localTax: 2700, totalDeduction: 52200, netPay: 2447800 },
    needsCpaReview: true,
    cpaReviewReason: '일용직 일당 15만원 초과분 산식((일급-15만)*2.7%)의 급여엔진 자동 산출 지원 여부 및 전표 분개 확인 필요',
  },
];
