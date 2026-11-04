import { describe, it, expect } from 'vitest';
import { loadByBucket, generateBuckets, getIsoWeekString } from './crpEngine';
import { CrpPlanItem, CrpRoutingStep, WorkCenterCapacityInput } from './types';

describe('CRP-1: pure loadByBucket engine', () => {
  it('주간(WEEK) 버킷 경계: 월요일 시작 및 주차 라벨 생성 검증', () => {
    const buckets = generateBuckets('2026-11-02', '2026-11-15', 'WEEK');
    expect(buckets.length).toBeGreaterThanOrEqual(2);
    // 2026-11-02 is Monday
    expect(buckets[0].start).toBe('2026-11-02');
    expect(buckets[0].end).toBe('2026-11-08');
    expect(buckets[0].label).toMatch(/^W\d{2}$/);
  });

  it('부하·가용능력 수치 벡터 및 가동률 계산 검증', () => {
    // 1 plan: 800 units on 2026-11-04 (Wednesday)
    const plans: CrpPlanItem[] = [
      {
        id: 'PO-1031',
        item_code: 'BRACKET-A',
        product_name: '브래킷A',
        quantity: 800,
        scheduled_date: '2026-11-04',
      },
    ];

    // Routing: 프레스 station, standard_hours = 0.033333 hr (2 minutes)
    // 800 * 2 min = 1,600 min load
    const routings: CrpRoutingStep[] = [
      {
        item: 'BRACKET-A',
        stationName: '프레스',
        standard_hours: 2 / 60, // 2 minutes = 0.03333 hr
      },
    ];

    // Capacity: 1 equipment, 8 hrs/day, 5 days/week = 40 hrs = 2,400 min
    // If utilization rate is 85%: 2,400 * 0.85 = 2,040 min capacity
    const capacities: Record<string, WorkCenterCapacityInput> = {
      프레스: {
        workcenter: '프레스',
        equipment_count: 1,
        daily_hours: 8,
      },
    };

    const res = loadByBucket(plans, routings, capacities, {
      startDate: '2026-11-02',
      endDate: '2026-11-08',
      bucketType: 'WEEK',
      utilizationRate: 85,
    });

    expect(res.heatmap).toHaveLength(1);
    const cell = res.heatmap[0];
    expect(cell.workcenter).toBe('프레스');
    expect(cell.load_min).toBe(1600);
    expect(cell.capacity_min).toBe(2040);
    // util = 1600 / 2040 * 100 = 78.43% -> 78% (NORMAL)
    expect(cell.util).toBe(78);
    expect(cell.status).toBe('NORMAL');
    expect(cell.contributing_orders).toHaveLength(1);
    expect(cell.contributing_orders[0].order_id).toBe('PO-1031');
  });

  it('과부하(util > 100%) 판정 및 원인 생산지시 목록 기록', () => {
    // 800 units, standard hours = 0.05 hr (3 minutes) -> 2,400 min
    // Capacity = 2,040 min -> 2,400 / 2,040 = 117.6% (OVERLOAD)
    const plans: CrpPlanItem[] = [
      {
        id: 'PO-OVERLOAD',
        item_code: 'BRACKET-A',
        product_name: '브래킷A',
        quantity: 800,
        scheduled_date: '2026-11-04',
      },
    ];
    const routings: CrpRoutingStep[] = [
      {
        item: 'BRACKET-A',
        stationName: '프레스',
        standard_hours: 0.05,
      },
    ];
    const capacities: Record<string, WorkCenterCapacityInput> = {
      프레스: {
        workcenter: '프레스',
        equipment_count: 1,
        daily_hours: 8,
      },
    };

    const res = loadByBucket(plans, routings, capacities, {
      startDate: '2026-11-02',
      endDate: '2026-11-08',
      bucketType: 'WEEK',
      utilizationRate: 85,
    });

    const cell = res.heatmap[0];
    expect(cell.util).toBeGreaterThan(100);
    expect(cell.status).toBe('OVERLOAD');
    expect(cell.contributing_orders[0].order_id).toBe('PO-OVERLOAD');
  });

  it('표준시간 미설정 시 0분 처리 및 누락 목록 반환 (COST-1 결정 일치)', () => {
    const plans: CrpPlanItem[] = [
      {
        id: 'PO-NO-STD',
        item_code: 'NEW-PART',
        product_name: '신규부품',
        quantity: 100,
        scheduled_date: '2026-11-04',
      },
    ];
    const routings: CrpRoutingStep[] = [
      {
        item: 'NEW-PART',
        stationName: '조립',
        // standard_hours 누락
      },
    ];

    const res = loadByBucket(plans, routings, {}, {
      startDate: '2026-11-02',
      endDate: '2026-11-08',
    });

    expect(res.missing_standard_hours).toHaveLength(1);
    expect(res.missing_standard_hours[0].item).toBe('NEW-PART');
    expect(res.missing_standard_hours[0].station_name).toBe('조립');
    expect(res.heatmap[0].load_min).toBe(0);
  });

  it('일별(DAY) 버킷에서 주말/교대 없는 날 능력 0 검증', () => {
    // 2026-11-07 is Saturday
    const buckets = generateBuckets('2026-11-07', '2026-11-07', 'DAY');
    expect(buckets).toHaveLength(1);

    const res = loadByBucket([], [], {
      도장: { workcenter: '도장', equipment_count: 1, daily_hours: 8 },
    }, {
      startDate: '2026-11-07',
      endDate: '2026-11-07',
      bucketType: 'DAY',
    });

    expect(res.heatmap[0].capacity_min).toBe(0);
    expect(res.heatmap[0].util).toBe(0);
  });
});
