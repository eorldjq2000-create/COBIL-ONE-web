import { describe, expect, it } from 'vitest';
import { buildPrBody, ShortagePrRow } from './shorts.logic';

describe('shorts.leadTime - buildPrBody lead_time_days calculation', () => {
  const fixedTodayKst = '2026-10-09';

  it('전부 없음 (leadTimeDays 미설정) → 기본 +7일', () => {
    const rows: ShortagePrRow[] = [
      { itemId: 'item-1', name: '자재 1', shortage: 5 },
      { itemId: 'item-2', name: '자재 2', shortage: 3 },
    ];
    const body = buildPrBody(rows, fixedTodayKst);
    expect(body.needed_by).toBe('2026-10-16');
  });

  it('3·14 섞임 → 최댓값인 +14일', () => {
    const rows: ShortagePrRow[] = [
      { itemId: 'item-1', name: '자재 1', shortage: 2, leadTimeDays: 3 },
      { itemId: 'item-2', name: '자재 2', shortage: 4, leadTimeDays: 14 },
    ];
    const body = buildPrBody(rows, fixedTodayKst);
    expect(body.needed_by).toBe('2026-10-23');
  });

  it('하나만 21 (다른 항목 미설정) → +21일', () => {
    const rows: ShortagePrRow[] = [
      { itemId: 'item-1', name: '자재 1', shortage: 5, leadTimeDays: 21 },
      { itemId: 'item-2', name: '자재 2', shortage: 1 },
    ];
    const body = buildPrBody(rows, fixedTodayKst);
    expect(body.needed_by).toBe('2026-10-30');
  });

  it('0·null 은 무시 → 유효한 값이 없으므로 기본 +7일', () => {
    const rows: ShortagePrRow[] = [
      { itemId: 'item-1', name: '자재 1', shortage: 3, leadTimeDays: 0 },
      { itemId: 'item-2', name: '자재 2', shortage: 2, leadTimeDays: null },
    ];
    const body = buildPrBody(rows, fixedTodayKst);
    expect(body.needed_by).toBe('2026-10-16');
  });

  it('1 → +1일', () => {
    const rows: ShortagePrRow[] = [
      { itemId: 'item-1', name: '자재 1', shortage: 10, leadTimeDays: 1 },
    ];
    const body = buildPrBody(rows, fixedTodayKst);
    expect(body.needed_by).toBe('2026-10-10');
  });
});
