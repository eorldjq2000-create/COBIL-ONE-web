import { describe, it, expect } from 'vitest';
import {
  computeLeaveGrants,
  addMonthsCivil,
  LeaveMode,
} from './leaveEntitlement';

function sumDays(grants: ReturnType<typeof computeLeaveGrants>, bucket: 'MONTHLY' | 'ANNUAL'): number {
  return grants
    .filter((g) => g.bucket === bucket)
    .reduce((acc, curr) => acc + curr.days, 0);
}

describe('leaveEntitlement - SPEC §6 23건 테스트표', () => {
  const testTable: Array<{
    id: number;
    mode: LeaveMode;
    joinDate: string | null;
    asOf: string;
    expectedMonthly: number;
    expectedAnnual: number;
    desc: string;
  }> = [
    { id: 1, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2025-03-15', expectedMonthly: 0, expectedAnnual: 0, desc: '1개월 전' },
    { id: 2, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2025-04-01', expectedMonthly: 0, expectedAnnual: 0, desc: '발생 전날' },
    { id: 3, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2025-04-02', expectedMonthly: 1, expectedAnnual: 0, desc: '첫 월차' },
    { id: 4, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2025-12-31', expectedMonthly: 9, expectedAnnual: 0, desc: '연도 경계에도 누적 유지' },
    { id: 5, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2026-03-01', expectedMonthly: 11, expectedAnnual: 0, desc: '최대 11, 소멸 당일까지 유효' },
    { id: 6, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2026-03-02', expectedMonthly: 0, expectedAnnual: 15, desc: '월차 소멸 + 1주년 15' },
    { id: 7, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2028-03-01', expectedMonthly: 0, expectedAnnual: 15, desc: '만 2년차는 15' },
    { id: 8, mode: 'HIRE_DATE', joinDate: '2025-03-02', asOf: '2028-03-02', expectedMonthly: 0, expectedAnnual: 16, desc: '만 3년 +1' },
    { id: 9, mode: 'HIRE_DATE', joinDate: '2005-01-10', asOf: '2026-01-10', expectedMonthly: 0, expectedAnnual: 25, desc: '만 21년 = 25' },
    { id: 10, mode: 'HIRE_DATE', joinDate: '2000-01-10', asOf: '2026-06-01', expectedMonthly: 0, expectedAnnual: 25, desc: '상한 25' },
    { id: 11, mode: 'HIRE_DATE', joinDate: '2025-01-31', asOf: '2025-02-28', expectedMonthly: 0, expectedAnnual: 0, desc: '2/31 없음 → 3/1 발생' },
    { id: 12, mode: 'HIRE_DATE', joinDate: '2025-01-31', asOf: '2025-03-01', expectedMonthly: 1, expectedAnnual: 0, desc: '민법 160조' },
    { id: 13, mode: 'HIRE_DATE', joinDate: '2024-02-29', asOf: '2025-02-28', expectedMonthly: 11, expectedAnnual: 0, desc: '윤일 입사, 1주년 전' },
    { id: 14, mode: 'HIRE_DATE', joinDate: '2024-02-29', asOf: '2025-03-01', expectedMonthly: 0, expectedAnnual: 15, desc: '윤일 1주년 = 3/1' },
    { id: 15, mode: 'HIRE_DATE', joinDate: null, asOf: '2026-01-01', expectedMonthly: 0, expectedAnnual: 0, desc: '입사일 미입력' },
    { id: 16, mode: 'OFF', joinDate: '2020-01-01', asOf: '2026-01-01', expectedMonthly: 0, expectedAnnual: 0, desc: '자동부여 없음' },
    { id: 17, mode: 'HIRE_DATE', joinDate: '2026-10-01', asOf: '2026-09-25', expectedMonthly: 0, expectedAnnual: 0, desc: '입사 예정자' },
    { id: 18, mode: 'FISCAL_JAN1', joinDate: '2025-07-01', asOf: '2025-12-31', expectedMonthly: 5, expectedAnnual: 0, desc: '첫해 월차는 입사일 기준' },
    { id: 19, mode: 'FISCAL_JAN1', joinDate: '2025-07-01', asOf: '2026-01-01', expectedMonthly: 6, expectedAnnual: 8, desc: '15×184/365=7.56 → 올림 8' },
    { id: 20, mode: 'FISCAL_JAN1', joinDate: '2025-07-01', asOf: '2026-07-01', expectedMonthly: 0, expectedAnnual: 8, desc: '월차 1주년 소멸, 비례분 유지' },
    { id: 21, mode: 'FISCAL_JAN1', joinDate: '2025-07-01', asOf: '2027-01-01', expectedMonthly: 0, expectedAnnual: 15, desc: '비례분 12/31 소멸, 만 1년 15' },
    { id: 22, mode: 'FISCAL_JAN1', joinDate: '2025-01-01', asOf: '2028-01-01', expectedMonthly: 0, expectedAnnual: 16, desc: '1/1 입사는 만 3년 → 16(입사일 기준과 동일)' },
    { id: 23, mode: 'FISCAL_JAN1', joinDate: '2025-12-31', asOf: '2026-01-01', expectedMonthly: 0, expectedAnnual: 1, desc: '재직 1일 → 올림 1' },
  ];

  testTable.forEach((tc) => {
    it(`Test #${tc.id}: ${tc.mode} (${tc.joinDate} ~ asOf ${tc.asOf}) - ${tc.desc}`, () => {
      const grants = computeLeaveGrants({
        joinDate: tc.joinDate,
        asOf: tc.asOf,
        mode: tc.mode,
      });

      const actualMonthly = sumDays(grants, 'MONTHLY');
      const actualAnnual = sumDays(grants, 'ANNUAL');

      expect(actualMonthly).toBe(tc.expectedMonthly);
      expect(actualAnnual).toBe(tc.expectedAnnual);
    });
  });

  describe('추가 단언 (민법 160조 연산 검증)', () => {
    it("addMonthsCivil('2025-01-31', 1) === '2025-03-01'", () => {
      expect(addMonthsCivil('2025-01-31', 1)).toBe('2025-03-01');
    });

    it("addMonthsCivil('2025-01-28', 1) === '2025-02-28'", () => {
      expect(addMonthsCivil('2025-01-28', 1)).toBe('2025-02-28');
    });

    it("addMonthsCivil('2024-02-29', 12) === '2025-03-01'", () => {
      expect(addMonthsCivil('2024-02-29', 12)).toBe('2025-03-01');
    });
  });
});
