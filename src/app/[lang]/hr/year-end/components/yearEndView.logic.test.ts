import { describe, it, expect } from 'vitest';
import {
  formatSettlementType,
  sortWarnings,
  getWarningInfo,
  getWarningPriority,
  validateDeductionFormValues,
  shouldShowUnverifiedBanner,
  getUnverifiedDisclaimer,
  formatPeriodLabel,
} from './yearEndView.logic';

describe('yearEndView.logic 단위 테스트', () => {
  describe('1. 환급/추가징수/0 문구 분기', () => {
    it('양수 금액은 [추가징수] 문구와 + 기호를 반환한다', () => {
      const res = formatSettlementType(350000);
      expect(res.type).toBe('ADDITIONAL');
      expect(res.badgeLabel).toBe('추가징수');
      expect(res.prefix).toBe('+');
      expect(res.amount).toBe(350000);
      expect(res.displayText).toBe('[추가징수] +350,000원');
    });

    it('음수 금액은 [환급] 문구와 - 기호를 반환한다', () => {
      const res = formatSettlementType(-125000);
      expect(res.type).toBe('REFUND');
      expect(res.badgeLabel).toBe('환급');
      expect(res.prefix).toBe('-');
      expect(res.amount).toBe(-125000);
      expect(res.displayText).toBe('[환급] -125,000원');
    });

    it('0원 금액은 [정산세액 없음] 문구를 반환한다', () => {
      const res = formatSettlementType(0);
      expect(res.type).toBe('ZERO');
      expect(res.badgeLabel).toBe('정산세액 없음');
      expect(res.prefix).toBe('');
      expect(res.amount).toBe(0);
      expect(res.displayText).toBe('[정산세액 없음] 0원');
    });

    it('소수점 금액은 반올림 처리하여 포맷한다', () => {
      const res = formatSettlementType(1499.6);
      expect(res.amount).toBe(1500);
      expect(res.displayText).toBe('[추가징수] +1,500원');
    });
  });

  describe('2. 경고 우선순위 정렬 및 뱃지 정보', () => {
    it('정해진 우선순위(중복 > 미마감 > 전표차이 > 기본공제) 순으로 정렬한다', () => {
      const raw = ['DEFAULT_INPUT', 'DUPLICATE_MONTH', 'JOURNAL_DIFF', 'UNLOCKED_MONTH'];
      const sorted = sortWarnings(raw);
      expect(sorted).toEqual([
        'DUPLICATE_MONTH',
        'UNLOCKED_MONTH',
        'JOURNAL_DIFF',
        'DEFAULT_INPUT',
      ]);
    });

    it('빈 배열이나 null/undefined 입력도 안전하게 빈 배열을 반환한다', () => {
      expect(sortWarnings([])).toEqual([]);
      expect(sortWarnings(null)).toEqual([]);
      expect(sortWarnings(undefined)).toEqual([]);
    });

    it('알 수 없는 경고는 최하위 우선순위(99)를 부여받는다', () => {
      expect(getWarningPriority('CUSTOM_UNKNOWN')).toBe(99);
      const sorted = sortWarnings(['CUSTOM_UNKNOWN', 'UNLOCKED_MONTH']);
      expect(sorted).toEqual(['UNLOCKED_MONTH', 'CUSTOM_UNKNOWN']);
    });

    it('getWarningInfo가 각 경고별 설명과 위험도(variant)를 올바르게 매핑한다', () => {
      expect(getWarningInfo('DUPLICATE_MONTH').variant).toBe('danger');
      expect(getWarningInfo('UNLOCKED_MONTH').variant).toBe('danger');
      expect(getWarningInfo('JOURNAL_DIFF').variant).toBe('warning');
      expect(getWarningInfo('DEFAULT_INPUT').variant).toBe('info');
      expect(getWarningInfo('OTHER').label).toBe('OTHER');
    });
  });

  describe('3. 입력 폼 값 검증 (빈 문자열·소수·음수·자녀>부양)', () => {
    it('정상 범위의 정수 입력은 유효성 검증을 통과한다', () => {
      const res = validateDeductionFormValues({ dependents_count: 3, children_8_20: 2 });
      expect(res.isValid).toBe(true);
      expect(res.parsed).toEqual({ dependents_count: 3, children_8_20: 2 });
    });

    it('빈 문자열 입력은 에러를 반환한다', () => {
      const res = validateDeductionFormValues({ dependents_count: '', children_8_20: '' });
      expect(res.isValid).toBe(false);
      expect(res.errors.dependents_count).toContain('기본공제 인원을 입력해주세요');
      expect(res.errors.children_8_20).toContain('자녀 수를 입력해주세요');
    });

    it('소수점(실수) 입력은 정수 에러를 반환한다', () => {
      const res = validateDeductionFormValues({ dependents_count: 2.5, children_8_20: 1.2 });
      expect(res.isValid).toBe(false);
      expect(res.errors.dependents_count).toContain('정수');
      expect(res.errors.children_8_20).toContain('정수');
    });

    it('음수 입력은 범위 에러를 반환한다', () => {
      const res = validateDeductionFormValues({ dependents_count: -1, children_8_20: -2 });
      expect(res.isValid).toBe(false);
      expect(res.errors.dependents_count).toContain('1명 이상');
      expect(res.errors.children_8_20).toContain('0명 이상');
    });

    it('기본공제 20명 초과 시 에러를 반환한다', () => {
      const res = validateDeductionFormValues({ dependents_count: 21, children_8_20: 0 });
      expect(res.isValid).toBe(false);
      expect(res.errors.dependents_count).toContain('최대 20명');
    });

    it('8~20세 자녀 수가 본인을 제외한 부양가족 수(dependents - 1)를 초과하면 에러를 반환한다', () => {
      const res = validateDeductionFormValues({ dependents_count: 2, children_8_20: 2 });
      expect(res.isValid).toBe(false);
      expect(res.errors.children_8_20).toContain('본인을 제외한 부양가족 수');
    });

    it('본인 1인 단독 가구에서 자녀가 1명 이상이면 에러를 반환한다', () => {
      const res = validateDeductionFormValues({ dependents_count: 1, children_8_20: 1 });
      expect(res.isValid).toBe(false);
      expect(res.errors.children_8_20).toContain('초과할 수 없습니다');
    });
  });

  describe('4. verified 배너 결정', () => {
    it('verified가 false, null, undefined이면 미검증 배너를 노출해야 한다', () => {
      expect(shouldShowUnverifiedBanner(false)).toBe(true);
      expect(shouldShowUnverifiedBanner(null)).toBe(true);
      expect(shouldShowUnverifiedBanner(undefined)).toBe(true);
    });

    it('verified가 true이면 미검증 배너를 노출하지 않는다', () => {
      expect(shouldShowUnverifiedBanner(true)).toBe(false);
    });

    it('미검증 안내 문구는 법정 고지 문구를 포함한다', () => {
      expect(getUnverifiedDisclaimer()).toBe('세무사 검증 전 참고용 — 신고에 사용 금지');
    });
  });

  describe('5. 12개월 미만 표시', () => {
    it('12개월 이상인 경우 정상 12개월 라벨을 반환한다', () => {
      const res = formatPeriodLabel(12);
      expect(res.isPartial).toBe(false);
      expect(res.count).toBe(12);
      expect(res.label).toBe('12개월');
    });

    it('12개월 미만인 경우 (12개월 미만) 표기를 포함한다', () => {
      const res = formatPeriodLabel(8);
      expect(res.isPartial).toBe(true);
      expect(res.count).toBe(8);
      expect(res.label).toBe('8개월 (12개월 미만)');
    });

    it('months 배열로부터 개월 수를 산출할 수 있다', () => {
      const months = ['2026-01', '2026-02', '2026-03'];
      const res = formatPeriodLabel(undefined, months);
      expect(res.isPartial).toBe(true);
      expect(res.count).toBe(3);
      expect(res.label).toBe('3개월 (12개월 미만)');
    });
  });
});
