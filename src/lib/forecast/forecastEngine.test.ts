import { describe, it, expect } from 'vitest';
import { forecastMA, forecastWMA, forecastSES, forecastSeasonal } from './methods';
import { calculateMAPE, evaluateMethods, selectBestMethod } from './backtest';
import { runItemForecast, buildForecastSnapshot } from './forecastEngine';
import { MonthlyDemand } from './types';

describe('FCST-1: Forecasting Pure Engine & Methods', () => {
  it('MA(3): 최근 3개월의 단순 이동평균 수치 벡터 검증', () => {
    const history: MonthlyDemand[] = [
      { month: '2026-01', qty: 100 },
      { month: '2026-02', qty: 200 },
      { month: '2026-03', qty: 300 },
    ];
    const res = forecastMA(history, 3);
    expect(res).toHaveLength(3);
    // 1st month: (100 + 200 + 300) / 3 = 200
    expect(res[0]).toEqual({ month: '2026-04', qty: 200 });
    // 2nd month: (200 + 300 + 200) / 3 = 233.33 -> 233
    expect(res[1]).toEqual({ month: '2026-05', qty: 233 });
    // 3rd month: (300 + 200 + 233.33) / 3 = 244.44 -> 244
    expect(res[2]).toEqual({ month: '2026-06', qty: 244 });
  });

  it('WMA(3): 가중치(0.5, 0.3, 0.2) 수치 벡터 검증', () => {
    const history: MonthlyDemand[] = [
      { month: '2026-01', qty: 100 },
      { month: '2026-02', qty: 200 },
      { month: '2026-03', qty: 300 },
    ];
    const res = forecastWMA(history, 2);
    expect(res).toHaveLength(2);
    // 1st month: 300 * 0.5 + 200 * 0.3 + 100 * 0.2 = 150 + 60 + 20 = 230
    expect(res[0]).toEqual({ month: '2026-04', qty: 230 });
    // 2nd month: 230 * 0.5 + 300 * 0.3 + 200 * 0.2 = 115 + 90 + 40 = 245
    expect(res[1]).toEqual({ month: '2026-05', qty: 245 });
  });

  it('SES: alpha 0.3 지수평활 수치 벡터 검증', () => {
    const history: MonthlyDemand[] = [
      { month: '2026-01', qty: 100 },
      { month: '2026-02', qty: 200 },
      { month: '2026-03', qty: 300 },
    ];
    // S0 = 100
    // S1 = 0.3 * 200 + 0.7 * 100 = 60 + 70 = 130
    // S2 = 0.3 * 300 + 0.7 * 130 = 90 + 91 = 181
    const res = forecastSES(history, 0.3, 2);
    expect(res).toHaveLength(2);
    expect(res[0]).toEqual({ month: '2026-04', qty: 181 });
    expect(res[1]).toEqual({ month: '2026-05', qty: 181 });
  });

  it('SEASONAL: 12개월 이상 계절지수법 수치 벡터 검증', () => {
    const history: MonthlyDemand[] = [];
    for (let m = 1; m <= 12; m++) {
      const monthStr = `2025-${String(m).padStart(2, '0')}`;
      // 12월에 성수기 2배
      history.push({ month: monthStr, qty: m === 12 ? 240 : 120 });
    }
    const res = forecastSeasonal(history, 3);
    expect(res).toHaveLength(3);
    expect(res[0].month).toBe('2026-01');
    expect(res[1].month).toBe('2026-02');
    expect(res[2].month).toBe('2026-03');
  });

  it('MAPE: 0 나눗셈 방지 (실적 0인 월 제외)', () => {
    const actuals = [100, 0, 200];
    const predicted = [110, 50, 190];
    // index 1은 actual=0이므로 제외
    // index 0: |100 - 110| / 100 = 0.1
    // index 2: |200 - 190| / 200 = 0.05
    // 평균 APE = (0.1 + 0.05) / 2 = 0.075 -> 7.5%
    const mape = calculateMAPE(actuals, predicted);
    expect(mape).toBe(7.5);
  });

  it('데이터 부족 처리 (< 3개월이면 INSUFFICIENT_DATA 반환)', () => {
    const shortHistory: MonthlyDemand[] = [
      { month: '2026-01', qty: 50 },
      { month: '2026-02', qty: 60 },
    ];
    const result = runItemForecast({
      itemId: 'ITEM-SHORT',
      itemName: '신제품B',
      history: shortHistory,
    });
    expect(result.status).toBe('INSUFFICIENT_DATA');
    expect(result.selectedMethod).toBe('INSUFFICIENT_DATA');
    expect(result.forecast).toEqual([]);
    expect(result.reason).toContain('3개월 이상');
  });

  it('백테스트 기반 자동 최소 MAPE 방법 선택 및 스냅샷 생성', () => {
    const history: MonthlyDemand[] = [
      { month: '2025-10', qty: 100 },
      { month: '2025-11', qty: 102 },
      { month: '2025-12', qty: 101 },
      { month: '2026-01', qty: 100 },
      { month: '2026-02', qty: 103 },
      { month: '2026-03', qty: 101 },
      { month: '2026-04', qty: 102 },
    ];
    const snapshot = buildForecastSnapshot(
      [{ itemId: 'BRACKET-A', itemName: '브래킷A', history }],
      '2026-04',
      'test-uid'
    );
    expect(snapshot.items).toHaveLength(1);
    const itemRes = snapshot.items[0];
    expect(itemRes.status).toBe('OK');
    expect(itemRes.forecast).toHaveLength(3);
    expect(itemRes.mape).not.toBeNull();
  });
});
