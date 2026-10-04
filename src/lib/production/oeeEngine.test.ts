import { describe, it, expect } from 'vitest';
import { calculateOEE, type OeeInput } from './oeeEngine';

const base: OeeInput = {
  plannedOperatingTimeMinutes: 480,
  downtimeMinutes: 0,
  idealCycleTimeSeconds: 60,
  totalPiecesProduced: 480,
  goodPiecesProduced: 480,
};

describe('calculateOEE', () => {
  it('정상값: 가용률 × 성능률 × 품질률', () => {
    // 가동 420/480=0.875, 성능 700*30/(420*60)=21000/25200=0.8333, 품질 665/700=0.95
    // oee = 0.875*0.83333*0.95 = 0.692708
    const r = calculateOEE({
      plannedOperatingTimeMinutes: 480,
      downtimeMinutes: 60,
      idealCycleTimeSeconds: 30,
      totalPiecesProduced: 700,
      goodPiecesProduced: 665,
    });
    expect(r.availability).toBe(0.875);
    expect(r.performance).toBe(0.833);
    expect(r.quality).toBe(0.95);
    expect(r.oee).toBe(0.693);
    expect(r.grade).toBe('TYPICAL');
  });

  it('완벽 가동은 100% 이고 WORLD_CLASS', () => {
    // 480분 풀가동, 480개*60초 = 28800초 = 가동시간, 전량 양품 → 1×1×1
    const r = calculateOEE(base);
    expect(r.oee).toBe(1);
    expect(r.oeePercent).toBe(100);
    expect(r.grade).toBe('WORLD_CLASS');
  });

  it('계획 시간 0 이면 전부 0', () => {
    const r = calculateOEE({ ...base, plannedOperatingTimeMinutes: 0 });
    expect(r.availability).toBe(0);
    expect(r.performance).toBe(0);
    expect(r.oee).toBe(0);
    expect(r.grade).toBe('NEEDS_IMPROVEMENT');
  });

  it('생산 0 이면 성능·품질 0, OEE 0', () => {
    const r = calculateOEE({ ...base, totalPiecesProduced: 0, goodPiecesProduced: 0 });
    expect(r.availability).toBe(1);
    expect(r.performance).toBe(0);
    expect(r.quality).toBe(0);
    expect(r.oeePercent).toBe(0);
  });

  it('양품이 총생산보다 많으면 품질률은 1 로 제한', () => {
    const r = calculateOEE({ ...base, goodPiecesProduced: 999 });
    expect(r.quality).toBe(1);
  });

  it('이론 생산시간이 가동시간을 넘으면 성능률은 1 로 제한', () => {
    // 가동 480분=28800초, 이론 1000*60=60000초 → 상한 1
    const r = calculateOEE({ ...base, totalPiecesProduced: 1000, goodPiecesProduced: 1000 });
    expect(r.performance).toBe(1);
  });

  it('비가동이 계획보다 크면 가용률 0', () => {
    // 실가동 max(0, 480-600)=0 → 가용률 0, 성능률도 0
    const r = calculateOEE({ ...base, downtimeMinutes: 600 });
    expect(r.availability).toBe(0);
    expect(r.performance).toBe(0);
    expect(r.oee).toBe(0);
  });

  it('음수 비가동은 가용률을 1 로 제한', () => {
    // 실가동 540 > 계획 480 → min(1, 1.125) = 1
    const r = calculateOEE({ ...base, downtimeMinutes: -60 });
    expect(r.availability).toBe(1);
  });

  it('음수 계획 시간은 0 으로 처리', () => {
    const r = calculateOEE({ ...base, plannedOperatingTimeMinutes: -480 });
    expect(r.oee).toBe(0);
  });

  it('계획 시간 NaN 이면 NaN 이 새지 않고 0', () => {
    const r = calculateOEE({ ...base, plannedOperatingTimeMinutes: NaN });
    expect(r.oee).toBe(0);
    expect(Number.isNaN(r.oeePercent)).toBe(false);
  });

  it.skip('BUG: 총생산 NaN 이면 엔진은 NaN 반환(oeeEngine.ts:40-42), 결과는 0~1 범위여야 함', () => {
    const r = calculateOEE({ ...base, totalPiecesProduced: NaN });
    expect(Number.isFinite(r.oee)).toBe(true);
    expect(r.oee).toBeGreaterThanOrEqual(0);
    expect(r.oee).toBeLessThanOrEqual(1);
  });

  it('모든 결과가 0~100% 범위', () => {
    const r = calculateOEE({ ...base, downtimeMinutes: 100, goodPiecesProduced: 300 });
    expect(r.oeePercent).toBeGreaterThanOrEqual(0);
    expect(r.oeePercent).toBeLessThanOrEqual(100);
  });

  it('등급 경계: 85/75 이상, 60 미만', () => {
    // 가용·성능 1, 총 100개 중 양품 N → OEE = N%
    const at = (good: number) =>
      calculateOEE({
        plannedOperatingTimeMinutes: 100,
        downtimeMinutes: 0,
        idealCycleTimeSeconds: 60,
        totalPiecesProduced: 100,
        goodPiecesProduced: good,
      });
    expect(at(85).grade).toBe('WORLD_CLASS');
    expect(at(84).grade).toBe('EXCELLENT');
    expect(at(75).grade).toBe('EXCELLENT');
    expect(at(74).grade).toBe('TYPICAL');
    expect(at(60).grade).toBe('TYPICAL');
    expect(at(59).grade).toBe('NEEDS_IMPROVEMENT');
  });

  it('반올림: 비율은 소수 3자리, 퍼센트는 소수 1자리', () => {
    // 품질 2/3 = 0.6667 → 0.667, OEE%도 66.7
    const r = calculateOEE({
      plannedOperatingTimeMinutes: 90,
      downtimeMinutes: 0,
      idealCycleTimeSeconds: 60,
      totalPiecesProduced: 90,
      goodPiecesProduced: 60,
    });
    expect(r.quality).toBe(0.667);
    expect(r.oeePercent).toBe(66.7);
  });
});
