import { ComplianceRule, ValidationResult } from '../types';

export const OvertimePremiumRule: ComplianceRule<number> = {
  id: 'overtime_premium_rate',
  name: '연장근로 가산율 검증',
  description: '근로기준법에 따른 연장근로 가산율 하한선(50%)을 검증합니다.',
  
  validate(rate: number, companyRate?: number): ValidationResult {
    // 1단계: 법정 의무 가드레일 (Hard Block)
    if (rate < 0.50) {
      return {
        level: 'HARD_BLOCK',
        message: `설정 오류: 연장근로 가산율 ${(rate * 100).toFixed(0)}%는 대한민국 근로기준법 제56조(가산율 50% 하한선) 위반 소지가 있어 시스템에 등록할 수 없습니다. 최소 50% 이상으로 재설정해 주십시오.`,
        legalBasis: '대한민국 근로기준법 제56조 1항'
      };
    }

    // 2단계: 회사 고유 취업규칙 가드레일 (Soft Warning)
    if (companyRate !== undefined && rate !== companyRate) {
      return {
        level: 'SOFT_WARN',
        message: `경고: 설정하신 가산율(${(rate * 100).toFixed(0)}%)이 사내 취업규칙 공식 합의안(${(companyRate * 100).toFixed(0)}%)과 불일치합니다. 내부 결재가 필요할 수 있습니다.`,
        legalBasis: '사내 취업규칙 및 단체협약'
      };
    }

    return {
      level: 'PASS',
      message: '검증 통과',
      legalBasis: '준법'
    };
  }
};
