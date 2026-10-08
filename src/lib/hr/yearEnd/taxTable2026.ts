import { TaxTable } from './types';

/**
 * 2026 귀속 소득세법 세액표 및 공제 상수 (개발자 초안)
 * 주의: 세무사 검증 전까지 verified: false 유지.
 */
export const UNVERIFIED_DISCLAIMER = '세무사 검증 전 참고용 — 신고에 사용 금지';

export const TAX_TABLE_2026: TaxTable = {
  version: '2026.1-draft',
  effectiveYear: 2026,
  verified: false, // 세무사 확인
  sourceNote: '소득세법 §47·§50·§51·§55·§59 개발자 초안 // 세무사 확인',
  warningNote: UNVERIFIED_DISCLAIMER,

  // 소득세법 제55조 종합소득세율 // 세무사 확인
  brackets: [
    { min: 0, max: 14_000_000, rate: 0.06, progressiveDeduction: 0 },
    { min: 14_000_000, max: 50_000_000, rate: 0.15, progressiveDeduction: 1_260_000 },
    { min: 50_000_000, max: 88_000_000, rate: 0.24, progressiveDeduction: 5_760_000 },
    { min: 88_000_000, max: 150_000_000, rate: 0.35, progressiveDeduction: 15_440_000 },
    { min: 150_000_000, max: 300_000_000, rate: 0.38, progressiveDeduction: 19_940_000 },
    { min: 300_000_000, max: 500_000_000, rate: 0.40, progressiveDeduction: 25_940_000 },
    { min: 500_000_000, max: 1_000_000_000, rate: 0.42, progressiveDeduction: 35_940_000 },
    { min: 1_000_000_000, max: null, rate: 0.45, progressiveDeduction: 65_940_000 },
  ],

  // 소득세법 제47조 근로소득공제 // 세무사 확인
  earnedIncomeDeduction: {
    brackets: [
      { min: 0, max: 5_000_000, baseDeduction: 0, rate: 0.70, excessOver: 0 },
      { min: 5_000_000, max: 15_000_000, baseDeduction: 3_500_000, rate: 0.40, excessOver: 5_000_000 },
      { min: 15_000_000, max: 45_000_000, baseDeduction: 7_500_000, rate: 0.15, excessOver: 15_000_000 },
      { min: 45_000_000, max: 100_000_000, baseDeduction: 12_000_000, rate: 0.05, excessOver: 45_000_000 },
      { min: 100_000_000, max: null, baseDeduction: 14_750_000, rate: 0.02, excessOver: 100_000_000 },
    ],
    maxDeduction: 20_000_000, // 공제액 2천만원 한도
  },

  // 소득세법 제50조 기본공제 (1인당 150만원) // 세무사 확인
  personalDeductionPerHead: 1_500_000,

  // 소득세법 제59조의4 제9항 표준세액공제 (13만원) // 세무사 확인
  standardTaxCredit: 130_000,

  // 소득세법 제59조 근로소득세액공제 // 세무사 확인
  earnedIncomeCredit: {
    taxThreshold: 1_300_000,
    belowRate: 0.55,
    aboveBase: 715_000,
    aboveRate: 0.30,
    limits: [
      { maxSalary: 33_000_000, baseLimit: 740_000 },
      {
        maxSalary: 70_000_000,
        baseLimit: 740_000,
        excessRate: 0.008,
        excessThreshold: 33_000_000,
        minLimitFloor: 660_000,
      },
      {
        maxSalary: 120_000_000,
        baseLimit: 660_000,
        excessRate: 0.50,
        excessThreshold: 70_000_000,
        minLimitFloor: 500_000,
      },
      {
        maxSalary: null,
        baseLimit: 500_000,
        excessRate: 0.50,
        excessThreshold: 120_000_000,
        minLimitFloor: 200_000, // 세무사 확인
      },
    ],
  },

  // 소득세법 제59조의2 자녀세액공제 (8세 이상 20세 이하 자녀) // 세무사 확인
  childCredit: {
    oneChild: 250_000,
    twoChildren: 550_000,
    extraPerChildAfterTwo: 400_000,
  },

  // 지방세법 제92조 개인지방소득세율 (소득세의 10%) // 세무사 확인
  localTaxRate: 0.1,

  // 사회보험 소득공제: 국민연금·건강·고용 등 근로자 부담분 전액 공제 // 세무사 확인
  insuranceDeductionFull: true,
};
