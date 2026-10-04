import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { forecastCashFlow } from './cashFlowForecastEngine';

const inflow = (dueDate: string, amount: number) => ({ dueDate, amount, customerName: 'c' });
const outflow = (dueDate: string, amount: number) => ({ dueDate, amount, vendorName: 'v', category: 'OTHER' as const });

describe('forecastCashFlow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // KST 2026-03-01 12:00 (UTC 03:00) — UTC·KST 날짜가 같은 시각. 첫 예측일 = 2026-03-02
    vi.setSystemTime(new Date('2026-03-01T03:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('유입·유출 없으면 잔액 그대로, 부족 위험 없음', () => {
    const r = forecastCashFlow({ initialCashBalance: 1000, inflows: [], outflows: [], daysAhead: 5 });
    expect(r.days30Balance).toBe(1000);
    expect(r.minProjectedBalance).toBe(1000);
    expect(r.isShortageRisk).toBe(false);
    expect(r.shortageAmount).toBe(0);
  });

  it('같은 날 여러 건은 합산', () => {
    // 100+200 유입, 50 유출 → 순증 250, 마감 1000+250
    const r = forecastCashFlow({
      initialCashBalance: 1000,
      inflows: [inflow('2026-03-02', 100), inflow('2026-03-02', 200)],
      outflows: [outflow('2026-03-02', 50)],
      daysAhead: 5,
    });
    const d = r.dailyProjections[0];
    expect(d.date).toBe('2026-03-02');
    expect(d.inflow).toBe(300);
    expect(d.outflow).toBe(50);
    expect(d.netChange).toBe(250);
    expect(d.closingBalance).toBe(1250);
  });

  it('오늘(03-01) 건은 예측에 포함되지 않음', () => {
    const r = forecastCashFlow({ initialCashBalance: 1000, inflows: [inflow('2026-03-01', 500)], outflows: [], daysAhead: 5 });
    expect(r.days30Balance).toBe(1000);
  });

  it('첫날(dayIndex 1 = 03-02)은 포함', () => {
    const r = forecastCashFlow({ initialCashBalance: 0, inflows: [inflow('2026-03-02', 500)], outflows: [], daysAhead: 5 });
    expect(r.dailyProjections[0].dayIndex).toBe(1);
    expect(r.days30Balance).toBe(500);
  });

  it('마지막 날(daysAhead=6 → 03-07)은 포함, 03-08 은 제외', () => {
    const inc = forecastCashFlow({ initialCashBalance: 0, inflows: [inflow('2026-03-07', 700)], outflows: [], daysAhead: 6 });
    expect(inc.days30Balance).toBe(700);
    const exc = forecastCashFlow({ initialCashBalance: 0, inflows: [inflow('2026-03-08', 700)], outflows: [], daysAhead: 6 });
    expect(exc.days30Balance).toBe(0);
  });

  it('30일 잔액은 30번째 날(03-31) 마감 기준', () => {
    // 03-31 유입 900 → 30번째 날 마감 900
    const r = forecastCashFlow({ initialCashBalance: 0, inflows: [inflow('2026-03-31', 900)], outflows: [], daysAhead: 30 });
    expect(r.days30Balance).toBe(900);
  });

  it('잔액이 음수가 되는 날과 부족액 표시', () => {
    // 100 - 300 = -200 (03-03), 이후 03-05 에 +50 → 최저점은 03-03
    const r = forecastCashFlow({
      initialCashBalance: 100,
      inflows: [inflow('2026-03-05', 50)],
      outflows: [outflow('2026-03-03', 300)],
      daysAhead: 6,
    });
    expect(r.minProjectedBalance).toBe(-200);
    expect(r.minBalanceDate).toBe('2026-03-03');
    expect(r.isShortageRisk).toBe(true);
    expect(r.shortageAmount).toBe(200);
    expect(r.summary).toContain('2026-03-03');
  });

  it('잔액이 정확히 0 이면 부족 위험 아님', () => {
    const r = forecastCashFlow({ initialCashBalance: 100, inflows: [], outflows: [outflow('2026-03-02', 100)], daysAhead: 3 });
    expect(r.minProjectedBalance).toBe(0);
    expect(r.isShortageRisk).toBe(false);
  });

  it('금액이 비어있는 항목은 0 으로 취급', () => {
    const r = forecastCashFlow({
      initialCashBalance: 100,
      inflows: [{ dueDate: '2026-03-02', amount: undefined as unknown as number, customerName: 'c' }],
      outflows: [],
      daysAhead: 3,
    });
    expect(r.days30Balance).toBe(100);
  });

  it('일별 결과는 5일 단위(0,5,..) 로 샘플링', () => {
    const r = forecastCashFlow({ initialCashBalance: 0, inflows: [], outflows: [], daysAhead: 11 });
    expect(r.dailyProjections.map(d => d.dayIndex)).toEqual([1, 6, 11]);
  });

  it.skip('BUG: 날짜 문자열이 UTC 기준(cashFlowForecastEngine.ts:61 toISOString), 법·규칙은 KST', () => {
    // UTC 2026-03-01T16:00 = KST 2026-03-02 01:00 → 첫 예측일은 KST 기준 03-03 이어야 함
    vi.setSystemTime(new Date('2026-03-01T16:00:00Z'));
    const r = forecastCashFlow({ initialCashBalance: 0, inflows: [], outflows: [], daysAhead: 3 });
    expect(r.dailyProjections[0].date).toBe('2026-03-03');
  });
});
