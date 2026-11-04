import { describe, it, expect } from 'vitest';
import {
  getKstQuarter,
  getQuarterEndKst,
  isDrillWarningNeeded,
  restoreDrillSchema,
} from './restoreDrillUtils';

describe('restoreDrillUtils', () => {
  describe('getKstQuarter (KST 분기 계산)', () => {
    it('2026-11-04은 2026Q4로 계산된다', () => {
      const d = new Date('2026-11-04T00:00:00Z');
      expect(getKstQuarter(d)).toBe('2026Q4');
    });

    it('KST 경계값: UTC 2026-03-31T15:00:00Z는 KST 2026-04-01T00:00:00이므로 2026Q2이다', () => {
      const d = new Date('2026-03-31T15:00:00Z');
      expect(getKstQuarter(d)).toBe('2026Q2');
    });

    it('2026-01-15는 2026Q1, 2026-07-20은 2026Q3이다', () => {
      expect(getKstQuarter(new Date('2026-01-15T00:00:00+09:00'))).toBe('2026Q1');
      expect(getKstQuarter(new Date('2026-07-20T00:00:00+09:00'))).toBe('2026Q3');
    });
  });

  describe('getQuarterEndKst', () => {
    it('2026Q4의 종료일은 2026-12-31 23:59:59.999 KST이다', () => {
      const end = getQuarterEndKst('2026Q4');
      expect(end.toISOString()).toBe('2026-12-31T14:59:59.999Z');
    });

    it('잘못된 분기 입력 시 예외를 던진다', () => {
      expect(() => getQuarterEndKst('invalid')).toThrow();
    });
  });

  describe('isDrillWarningNeeded (경고 조건)', () => {
    it('이번 분기에 연습이 완료되었으면 경고하지 않는다 (warning: false)', () => {
      const now = new Date('2026-12-15T00:00:00+09:00');
      const res = isDrillWarningNeeded(1, '2026Q4', now);
      expect(res.warning).toBe(false);
    });

    it('이번 분기 연습이 없고 분기 종료까지 30일 이내이면 경고한다 (warning: true)', () => {
      const now = new Date('2026-12-10T00:00:00+09:00'); // 12-31까지 21일 남음
      const res = isDrillWarningNeeded(0, '2026Q4', now);
      expect(res.warning).toBe(true);
      expect(res.daysLeft).toBeLessThanOrEqual(30);
    });

    it('이번 분기 연습이 없더라도 분기 종료까지 30일 초과이면 경고하지 않는다', () => {
      const now = new Date('2026-10-15T00:00:00+09:00'); // 12-31까지 77일 남음
      const res = isDrillWarningNeeded(0, '2026Q4', now);
      expect(res.warning).toBe(false);
      expect(res.daysLeft).toBeGreaterThan(30);
    });
  });

  describe('restoreDrillSchema 검증', () => {
    it('모든 필수 항목과 5개 체크리스트가 완료되면 유효하다', () => {
      const valid = {
        quarter: '2026Q4',
        scope: '전체 컬렉션 (Users, Companies, Lists)',
        target_project: 'cobilone-drill-test',
        duration_min: 25,
        result: 'OK' as const,
        notes: '정상 복구 확인 완료',
        checklist: [true, true, true, true, true],
      };
      const parseRes = restoreDrillSchema.safeParse(valid);
      expect(parseRes.success).toBe(true);
    });

    it('체크리스트 중 하나라도 false이면 검증 실패한다', () => {
      const invalid = {
        quarter: '2026Q4',
        scope: '전체',
        target_project: 'test',
        duration_min: 10,
        result: 'OK' as const,
        notes: '테스트',
        checklist: [true, true, false, true, true],
      };
      const parseRes = restoreDrillSchema.safeParse(invalid);
      expect(parseRes.success).toBe(false);
    });
  });
});
