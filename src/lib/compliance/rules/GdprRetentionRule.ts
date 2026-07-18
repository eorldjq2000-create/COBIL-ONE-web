import { ComplianceRule, ValidationResult } from '../types';

export const GdprRetentionRule: ComplianceRule<number> = {
  id: 'candidate_retention_days',
  name: '채용 탈락자 개인정보 보존 기한 검증',
  description: '개인정보보호법에 따른 채용 지원자 정보의 파기 시한(최대 3년)을 검증합니다.',
  
  validate(days: number, companyDays?: number): ValidationResult {
    const MAX_DAYS = 365 * 3; // 3년

    // 1단계: 법정 의무 가드레일 (Hard Block)
    if (days > MAX_DAYS) {
      return {
        level: 'HARD_BLOCK',
        message: `설정 오류: 탈락자 개인정보 보존 기한(${days}일)은 법정 최대 허용 기한인 3년(1095일)을 초과하여 저장할 수 없습니다.`,
        legalBasis: '개인정보보호법 및 채용절차법'
      };
    }

    // 2단계: 회사 고유 취업규칙 가드레일 (Soft Warning)
    if (companyDays !== undefined && days > companyDays) {
      return {
        level: 'SOFT_WARN',
        message: `경고: 설정하신 보존 기한(${days}일)이 사내 개인정보 처리방침(${companyDays}일)보다 깁니다. 정보주체의 동의 범위를 초과할 위험이 있습니다.`,
        legalBasis: '사내 개인정보 처리방침'
      };
    }

    return {
      level: 'PASS',
      message: '검증 통과',
      legalBasis: '준법'
    };
  }
};
