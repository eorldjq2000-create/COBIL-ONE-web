import { describe, it, expect } from 'vitest';
import { judgeWarranty } from './warrantyJudge';

describe('warrantyJudge', () => {
  const refToday = '2026-11-04';

  it('시리얼 정보 없으면 UNKNOWN 반환', () => {
    expect(judgeWarranty(null, refToday)).toBe('UNKNOWN');
    expect(judgeWarranty(undefined, refToday)).toBe('UNKNOWN');
    expect(judgeWarranty({}, refToday)).toBe('UNKNOWN');
  });

  it('보증 종료일이 오늘 이후이면 IN(보증 중)', () => {
    expect(judgeWarranty({ warranty_until: '2026-12-31' }, refToday)).toBe('IN');
    expect(judgeWarranty({ warranty_end_date: '2026-11-04' }, refToday)).toBe('IN');
  });

  it('보증 종료일이 오늘 이전이면 OUT(보증 만료/유상)', () => {
    expect(judgeWarranty({ warranty_until: '2026-11-03' }, refToday)).toBe('OUT');
    expect(judgeWarranty({ warranty_date: '2025-10-01' }, refToday)).toBe('OUT');
  });

  it('출하일 + 보증개월수 역산 보조 테스트', () => {
    // 2026-05-01 출하 + 12개월 보증 = 2027-05-01까지 유효
    expect(
      judgeWarranty(
        { shipped_at: '2026-05-01T00:00:00.000Z', warranty_months: 12 },
        refToday
      )
    ).toBe('IN');

    // 2025-01-01 출하 + 12개월 보증 = 2026-01-01 만료
    expect(
      judgeWarranty(
        { shipped_at: '2025-01-01T00:00:00.000Z', warranty_months: 12 },
        refToday
      )
    ).toBe('OUT');
  });
});
