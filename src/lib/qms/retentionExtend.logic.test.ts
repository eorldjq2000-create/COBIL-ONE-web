import { describe, it, expect } from 'vitest';
import { computeNewRetentionUntil, priceFor, addMonthsToKstDate } from './retentionExtend.logic';

describe('retentionExtend.logic', () => {
  describe('computeNewRetentionUntil', () => {
    it('아직 안 만료: 만료일(5년) + 12개월', () => {
      // 2024-01-15 작성 → 기본 만료일 2029-01-15. 오늘 2026-10-09 기준 아직 안 만료.
      // 2029-01-15 + 12개월 = 2030-01-15
      const result = computeNewRetentionUntil({
        documentDate: '2024-01-15',
        extensionMonths: 0,
        todayKst: '2026-10-09',
      });
      expect(result).toBe('2030-01-15');
    });

    it('이미 만료: 오늘(todayKst) + 12개월', () => {
      // 2018-05-10 작성 → 기본 만료일 2023-05-10. 오늘 2026-10-09 기준 이미 만료.
      // 오늘(2026-10-09) + 12개월 = 2027-10-09
      const result = computeNewRetentionUntil({
        documentDate: '2018-05-10',
        extensionMonths: 0,
        todayKst: '2026-10-09',
      });
      expect(result).toBe('2027-10-09');
    });

    it('retentionUntil 이 더 늦으면 그 기준 + 12개월', () => {
      // 2018-01-01 작성(기본 2023-01-01 만료)이나 이미 retentionUntil이 2028-05-01까지 설정되어 있는 경우
      // 오늘(2026-10-09)보다 2028-05-01이 더 늦으므로 2028-05-01 + 12개월 = 2029-05-01
      const result = computeNewRetentionUntil({
        documentDate: '2018-01-01',
        retentionUntil: '2028-05-01',
        todayKst: '2026-10-09',
      });
      expect(result).toBe('2029-05-01');
    });

    it('2월 29일 윤년 처리: 평년으로 이동 시 2월 28일로 클램핑', () => {
      // 2020-02-29(윤년) + 5년 → 2025-02-28(평년). 오늘이 2024-01-01이면 아직 미만료(2025-02-28).
      // 2025-02-28 + 12개월 = 2026-02-28
      const res1 = computeNewRetentionUntil({
        documentDate: '2020-02-29',
        todayKst: '2024-01-01',
      });
      expect(res1).toBe('2026-02-28');

      // 오늘이 윤일(2024-02-29)이고 이미 만료된 과거 문서 연장 시:
      // 오늘(2024-02-29) + 12개월 = 2025-02-28
      const res2 = computeNewRetentionUntil({
        documentDate: '2015-01-01',
        todayKst: '2024-02-29',
      });
      expect(res2).toBe('2025-02-28');
    });
  });

  describe('addMonthsToKstDate unit tests', () => {
    it('윤년 2월 29일에서 4년 뒤 윤년으로 이동 시 2월 29일 유지', () => {
      expect(addMonthsToKstDate('2020-02-29', 48)).toBe('2024-02-29');
    });

    it('31일 달에서 30일 달로 이동 시 말일 클램핑', () => {
      expect(addMonthsToKstDate('2026-01-31', 1)).toBe('2026-02-28');
      expect(addMonthsToKstDate('2026-03-31', 1)).toBe('2026-04-30');
    });
  });

  describe('priceFor', () => {
    it('1·9·10·50·100건 금액 및 구간별 할인율 검증', () => {
      // 1건: 할인 없음 (100)
      expect(priceFor(1)).toBe(100);

      // 9건: 할인 없음 (900)
      expect(priceFor(9)).toBe(900);

      // 10건: 10% 할인 (10 * 100 * 0.9 = 900)
      expect(priceFor(10)).toBe(900);

      // 50건: 20% 할인 (50 * 100 * 0.8 = 4000)
      expect(priceFor(50)).toBe(4000);

      // 100건: 30% 할인 (100 * 100 * 0.7 = 7000)
      expect(priceFor(100)).toBe(7000);
    });

    it('0 이하 건수는 0코인', () => {
      expect(priceFor(0)).toBe(0);
      expect(priceFor(-5)).toBe(0);
    });
  });
});
