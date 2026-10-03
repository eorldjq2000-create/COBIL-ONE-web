import { describe, it, expect } from 'vitest';
import { applyPeriod, ClientPriceError, PricePeriod } from './clientPrice';

describe('clientPrice.applyPeriod 2차 수정 검증 (Item 5)', () => {
  const today = '2026-10-03';

  it('시작된 기간에서 valid_to를 null(무기한)로 변경 시 409 PERIOD_ALREADY_STARTED', () => {
    const existing: PricePeriod[] = [
      {
        version: 1,
        unit_price: 1000,
        valid_from: '2026-10-01',
        valid_to: '2026-10-31',
        by: 'u1',
        at: '2026-10-01T00:00:00.000Z',
      },
    ];

    expect(() =>
      applyPeriod(
        existing,
        {
          unit_price: 1000,
          valid_from: '2026-10-01',
          valid_to: null,
          by: 'u1',
        },
        today,
        2,
        1
      )
    ).toThrowError(expect.objectContaining({ code: 'PERIOD_ALREADY_STARTED' }));
  });

  it('새 기간의 시작일이 오늘(KST) 이전이면 409 PERIOD_ALREADY_STARTED', () => {
    const existing: PricePeriod[] = [];

    expect(() =>
      applyPeriod(
        existing,
        {
          unit_price: 1500,
          valid_from: '2026-10-02',
          valid_to: null,
          by: 'u1',
        },
        today,
        1
      )
    ).toThrowError(expect.objectContaining({ code: 'PERIOD_ALREADY_STARTED' }));
  });

  it('새 열린 기간 등록 시 기존 기간의 자동 종료일이 오늘 이전이면 409 PERIOD_ALREADY_STARTED', () => {
    const existing: PricePeriod[] = [
      {
        version: 1,
        unit_price: 1000,
        valid_from: '2026-09-01',
        valid_to: null,
        by: 'u1',
        at: '2026-09-01T00:00:00.000Z',
      },
    ];

    // 새 기간이 오늘(2026-10-03) 시작하면 자동 종료일은 2026-10-02 (< today)
    expect(() =>
      applyPeriod(
        existing,
        {
          unit_price: 1200,
          valid_from: '2026-10-03',
          valid_to: null,
          by: 'u1',
        },
        today,
        2
      )
    ).toThrowError(expect.objectContaining({ code: 'PERIOD_ALREADY_STARTED' }));
  });

  it('새 기간이 내일(2026-10-04) 시작하면 자동 종료일은 오늘(2026-10-03 >= today)이므로 정상 적용', () => {
    const existing: PricePeriod[] = [
      {
        version: 1,
        unit_price: 1000,
        valid_from: '2026-09-01',
        valid_to: null,
        by: 'u1',
        at: '2026-09-01T00:00:00.000Z',
      },
    ];

    const res = applyPeriod(
      existing,
      {
        unit_price: 1200,
        valid_from: '2026-10-04',
        valid_to: null,
        by: 'u1',
      },
      today,
      2
    );

    expect(res.autoClosedPeriod?.valid_to).toBe('2026-10-03');
    expect(res.updatedPeriod.valid_from).toBe('2026-10-04');
    expect(res.updatedPeriod.unit_price).toBe(1200);
  });
});
