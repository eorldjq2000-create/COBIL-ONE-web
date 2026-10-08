import { describe, expect, it } from 'vitest';
import { calculateMode, calculateSpc, type SpcInspectionInput } from './spc';

describe('calculateMode', () => {
  it('returns mode from numbers array', () => {
    expect(calculateMode([5, 5, 3, 5, 4])).toBe(5);
    expect(calculateMode([])).toBeNull();
  });
});

describe('calculateSpc', () => {
  /**
   * 손계산 예시:
   * n = 5 일 때 계수: A2 = 0.577, D3 = 0, D4 = 2.114
   * 5개 검사의 xbar: [10.0, 10.2, 9.8, 10.4, 9.6] -> 합 50.0, X̄̄ = 10.0
   * 5개 검사의 r:    [4.0,  3.0,  3.0,  3.0,  2.0] -> 합 15.0, R̄ = 3.0
   * UCL_X = 10.0 + 0.577 * 3.0 = 11.731
   * LCL_X = 10.0 - 0.577 * 3.0 = 8.269
   * UCL_R = 2.114 * 3.0 = 6.342
   * LCL_R = 0 * 3.0 = 0
   */
  it('computes limits accurately for n=5 hand-calculated sample', () => {
    const inspections: SpcInspectionInput[] = [
      { id: '1', inspected_at: '2026-10-01T10:00:00Z', item_summary: [{ item_no: 1, name: '길이', n: 5, mean: 10.0, min: 8.0, max: 12.0, judgment: 'PASS', ng: 0 }] },
      { id: '2', inspected_at: '2026-10-02T10:00:00Z', item_summary: [{ item_no: 1, name: '길이', n: 5, mean: 10.2, min: 8.5, max: 11.5, judgment: 'PASS', ng: 0 }] },
      { id: '3', inspected_at: '2026-10-03T10:00:00Z', item_summary: [{ item_no: 1, name: '길이', n: 5, mean: 9.8, min: 8.0, max: 11.0, judgment: 'PASS', ng: 0 }] },
      { id: '4', inspected_at: '2026-10-04T10:00:00Z', item_summary: [{ item_no: 1, name: '길이', n: 5, mean: 10.4, min: 9.0, max: 12.0, judgment: 'PASS', ng: 0 }] },
      { id: '5', inspected_at: '2026-10-05T10:00:00Z', item_summary: [{ item_no: 1, name: '길이', n: 5, mean: 9.6, min: 8.5, max: 10.5, judgment: 'PASS', ng: 0 }] },
    ];

    const result = calculateSpc(inspections, 1);
    expect(result.reason).toBeNull();
    expect(result.limits).not.toBeNull();
    expect(result.limits?.repN).toBe(5);
    expect(result.limits?.xbarbar).toBeCloseTo(10.0, 4);
    expect(result.limits?.rbar).toBeCloseTo(3.0, 4);
    expect(result.limits?.uclX).toBeCloseTo(11.731, 3);
    expect(result.limits?.lclX).toBeCloseTo(8.269, 3);
    expect(result.limits?.uclR).toBeCloseTo(6.342, 3);
    expect(result.limits?.lclR).toBeCloseTo(0, 3);
  });

  it('returns TOO_FEW_POINTS when points count is less than 5', () => {
    const inspections: SpcInspectionInput[] = [
      { id: '1', inspected_at: '2026-10-01T10:00:00Z', item_summary: [{ item_no: 1, name: '폭', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: '2', inspected_at: '2026-10-02T10:00:00Z', item_summary: [{ item_no: 1, name: '폭', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: '3', inspected_at: '2026-10-03T10:00:00Z', item_summary: [{ item_no: 1, name: '폭', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: '4', inspected_at: '2026-10-04T10:00:00Z', item_summary: [{ item_no: 1, name: '폭', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
    ];

    const result = calculateSpc(inspections, 1);
    expect(result.points.length).toBe(4);
    expect(result.limits).toBeNull();
    expect(result.reason).toBe('TOO_FEW_POINTS');
  });

  it('uses mode of n when subgroup sizes vary', () => {
    const inspections: SpcInspectionInput[] = [
      { id: '1', inspected_at: '2026-10-01T10:00:00Z', item_summary: [{ item_no: 1, name: '두께', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: '2', inspected_at: '2026-10-02T10:00:00Z', item_summary: [{ item_no: 1, name: '두께', n: 4, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: '3', inspected_at: '2026-10-03T10:00:00Z', item_summary: [{ item_no: 1, name: '두께', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: '4', inspected_at: '2026-10-04T10:00:00Z', item_summary: [{ item_no: 1, name: '두께', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: '5', inspected_at: '2026-10-05T10:00:00Z', item_summary: [{ item_no: 1, name: '두께', n: 3, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
    ];

    const result = calculateSpc(inspections, 1);
    expect(result.limits?.repN).toBe(5);
  });

  it('returns SUBGROUP_UNSUPPORTED when mode n is 1 or greater than 10', () => {
    const inspections: SpcInspectionInput[] = Array.from({ length: 5 }, (_, i) => ({
      id: `${i}`,
      inspected_at: `2026-10-0${i + 1}T10:00:00Z`,
      item_summary: [{ item_no: 1, name: '외경', n: 1, mean: 10, min: 10, max: 10, judgment: 'PASS', ng: 0 }],
    }));

    const result = calculateSpc(inspections, 1);
    expect(result.points.length).toBe(5);
    expect(result.limits).toBeNull();
    expect(result.reason).toBe('SUBGROUP_UNSUPPORTED');
  });

  it('excludes inspections missing mean, min, max, or n', () => {
    const inspections: SpcInspectionInput[] = [
      { id: '1', inspected_at: '2026-10-01T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: null, min: 8, max: 12, judgment: 'PASS', ng: 0 }] },
      { id: '2', inspected_at: '2026-10-02T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: 10, min: undefined, max: 12, judgment: 'PASS', ng: 0 }] },
      { id: '3', inspected_at: '2026-10-03T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: 10, min: 8, max: 12, judgment: 'PASS', ng: 0 }] },
    ];

    const result = calculateSpc(inspections, 1);
    expect(result.points.length).toBe(1);
    expect(result.points[0].id).toBe('3');
  });

  it('flags outOfControl and outOfSpec correctly', () => {
    const inspections: SpcInspectionInput[] = [
      { id: '1', inspected_at: '2026-10-01T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: 10, min: 9, max: 11, lower: 8, upper: 12, judgment: 'PASS', ng: 0 }] },
      { id: '2', inspected_at: '2026-10-02T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: 10, min: 9, max: 11, lower: 8, upper: 12, judgment: 'PASS', ng: 0 }] },
      { id: '3', inspected_at: '2026-10-03T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: 10, min: 9, max: 11, lower: 8, upper: 12, judgment: 'PASS', ng: 0 }] },
      { id: '4', inspected_at: '2026-10-04T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: 10, min: 9, max: 11, lower: 8, upper: 12, judgment: 'PASS', ng: 0 }] },
      // 이탈 점: mean = 13.0 (UCL = 10 + 0.577 * 2 = 11.154 초과 및 upper = 12 초과)
      { id: '5', inspected_at: '2026-10-05T10:00:00Z', item_summary: [{ item_no: 1, name: '외경', n: 5, mean: 13, min: 9, max: 11, lower: 8, upper: 12, judgment: 'FAIL', ng: 1 }] },
    ];

    const result = calculateSpc(inspections, 1);
    const point5 = result.points.find((p) => p.id === '5');
    expect(point5?.outOfControl).toBe(true);
    expect(point5?.outOfSpec).toBe(true);

    const point1 = result.points.find((p) => p.id === '1');
    expect(point1?.outOfControl).toBeUndefined();
    expect(point1?.outOfSpec).toBeUndefined();
  });

  it('sorts points in chronological order', () => {
    const inspections: SpcInspectionInput[] = [
      { id: 'b', inspected_at: '2026-10-03T10:00:00Z', item_summary: [{ item_no: 1, name: 'A', n: 3, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: 'a', inspected_at: '2026-10-01T10:00:00Z', item_summary: [{ item_no: 1, name: 'A', n: 3, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
      { id: 'c', inspected_at: '2026-10-02T10:00:00Z', item_summary: [{ item_no: 1, name: 'A', n: 3, mean: 10, min: 9, max: 11, judgment: 'PASS', ng: 0 }] },
    ];

    const result = calculateSpc(inspections, 1);
    expect(result.points.map((p) => p.id)).toEqual(['a', 'c', 'b']);
  });
});
