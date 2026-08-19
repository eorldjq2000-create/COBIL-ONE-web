import { describe, expect, it, vi, beforeEach } from 'vitest';
import { calculateMpsSchedule, SalesOrderDemand, ProductionLineCapacity } from './mpsEngine';
import { hashPin, resolveAndVerifyPin } from './pinVerification';
import { evaluateMesClimateSafeguard } from './mesClimateSafeguard';
import { evaluateMoldMaintenanceSafeguard } from './moldMaintenanceSafeguard';

describe('production/mpsEngine', () => {
  it('calculates MPS schedules and flags capacity overages correctly', () => {
    const demands: SalesOrderDemand[] = [
      { order_id: 'ORD-12345678-01', item_code: 'PROD-A', qty: 100, due_date: '2026-08-20' },
      { order_id: 'ORD-87654321-02', item_code: 'PROD-B', qty: 1000, due_date: '2026-08-21' },
    ];
    const lines: ProductionLineCapacity[] = [
      { line_id: 'LINE-1', line_name: 'Main Assembly', max_hours_per_day: 16, hourly_output_qty: 50 },
    ];

    const plans = calculateMpsSchedule(demands, lines);
    expect(plans).toHaveLength(2);

    // Plan 1: 100 qty / 50 output = 2.0 hours, dailyMax = 16 * 50 = 800 (not over)
    expect(plans[0].plan_id).toBe('MPS-ORD-1234-1');
    expect(plans[0].required_hours).toBe(2);
    expect(plans[0].is_capacity_over).toBe(false);

    // Plan 2: 1000 qty > 800 (is capacity over)
    expect(plans[1].plan_id).toBe('MPS-ORD-8765-2');
    expect(plans[1].required_hours).toBe(20);
    expect(plans[1].is_capacity_over).toBe(true);
  });

  it('returns empty array when demands or lines are empty', () => {
    expect(calculateMpsSchedule([], [{ line_id: 'L1', line_name: 'L', max_hours_per_day: 8, hourly_output_qty: 10 }])).toEqual([]);
    expect(calculateMpsSchedule([{ order_id: 'O1', item_code: 'P1', qty: 10, due_date: '2026-08-20' }], [])).toEqual([]);
  });
});

describe('production/pinVerification', () => {
  it('generates consistent scrypt hash for PIN with salt', () => {
    const salt = 'test_salt_123';
    const hash1 = hashPin('1234', salt);
    const hash2 = hashPin('1234', salt);
    const hash3 = hashPin('5678', salt);

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
    expect(hash1).toHaveLength(64); // 32 bytes hex
  });

  it('verifies employee PIN against Firestore Private security collection', async () => {
    const salt = 'user_salt_abc';
    const hashedPin = hashPin('1234', salt);

    const secGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ pin_hash: hashedPin, pin_salt: salt }),
    });
    const secDoc = vi.fn(() => ({ get: secGet }));
    const privCollection = vi.fn(() => ({ doc: secDoc }));

    const userDoc = {
      id: 'uid-user-1',
      data: () => ({ is_approved: true, company_code: 'company-a', employee_id: 'EMP001' }),
    };

    const usersGet = vi.fn().mockResolvedValue({
      empty: false,
      docs: [userDoc],
    });

    const where2 = vi.fn(() => ({ limit: vi.fn(() => ({ get: usersGet })) }));
    const where1 = vi.fn(() => ({ where: where2 }));

    const adminDb: any = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            where: where1,
            doc: vi.fn(() => ({
              collection: privCollection,
            })),
          };
        }
        return {};
      }),
    };

    // Valid PIN
    const validResult = await resolveAndVerifyPin('company-a', 'EMP001', '1234', adminDb);
    expect(validResult).toEqual({ ok: true, uid: 'uid-user-1' });

    // Invalid PIN
    const invalidResult = await resolveAndVerifyPin('company-a', 'EMP001', '9999', adminDb);
    expect(invalidResult).toEqual({ ok: false, reason: 'INVALID_PIN' });
  });

  it('rejects unapproved users or missing PIN records', async () => {
    const unapprovedDoc = {
      id: 'uid-2',
      data: () => ({ is_approved: false, company_code: 'company-a', employee_id: 'EMP002' }),
    };

    const adminDb: any = {
      collection: vi.fn(() => ({
        where: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ empty: false, docs: [unapprovedDoc] }),
            })),
          })),
        })),
      })),
    };

    const res = await resolveAndVerifyPin('company-a', 'EMP002', '1234', adminDb);
    expect(res).toEqual({ ok: false, reason: 'NOT_APPROVED' });
  });
});

describe('production/mesClimateSafeguard', () => {
  it('triggers critical pause on extreme weather conditions', () => {
    const res = evaluateMesClimateSafeguard({
      processName: 'Cleanroom Packaging',
      tempCelsius: 36,
      humidityPct: 50,
      pm10: 50,
    });
    expect(res.actionType).toBe('CRITICAL_PAUSE');
    expect(res.badgeColor).toBe('rose');
    expect(res.triggerHvacControl).toBe(true);
  });

  it('triggers pause recommendation on cautionary conditions', () => {
    const res = evaluateMesClimateSafeguard({
      processName: 'Cleanroom Packaging',
      tempCelsius: 31,
      humidityPct: 75,
      pm10: 60,
    });
    expect(res.actionType).toBe('PAUSE_RECOMMENDED');
    expect(res.badgeColor).toBe('amber');
    expect(res.triggerHvacControl).toBe(true);
  });

  it('returns normal status when conditions are optimal', () => {
    const res = evaluateMesClimateSafeguard({
      processName: 'General Assembly',
      tempCelsius: 22,
      humidityPct: 45,
      pm10: 20,
    });
    expect(res.actionType).toBe('NORMAL');
    expect(res.badgeColor).toBe('emerald');
    expect(res.triggerHvacControl).toBe(false);
  });
});

describe('production/moldMaintenanceSafeguard', () => {
  it('recommends critical replacement when shots reach or exceed 100% capacity', () => {
    const res = evaluateMoldMaintenanceSafeguard({
      equipmentId: 'MOLD-001',
      equipmentName: 'Precision Injection Mold #1',
      currentShots: 100000,
      maxShots: 100000,
    });
    expect(res.actionType).toBe('CRITICAL_REPLACE');
    expect(res.wearPercent).toBe(100);
    expect(res.badgeColor).toBe('rose');
    expect(res.isWorkOrderRecommended).toBe(true);
  });

  it('triggers maintenance alert when shots reach 90% or above', () => {
    const res = evaluateMoldMaintenanceSafeguard({
      equipmentId: 'MOLD-002',
      equipmentName: 'Press Die #2',
      currentShots: 92000,
      maxShots: 100000,
    });
    expect(res.actionType).toBe('MAINTENANCE_REQUIRED');
    expect(res.wearPercent).toBe(92);
    expect(res.badgeColor).toBe('amber');
    expect(res.isWorkOrderRecommended).toBe(true);
  });

  it('reports normal status when wear percent is below 90%', () => {
    const res = evaluateMoldMaintenanceSafeguard({
      equipmentId: 'MOLD-003',
      equipmentName: 'Forming Tool #3',
      currentShots: 50000,
      maxShots: 100000,
    });
    expect(res.actionType).toBe('NORMAL');
    expect(res.wearPercent).toBe(50);
    expect(res.badgeColor).toBe('emerald');
    expect(res.isWorkOrderRecommended).toBe(false);
  });
});
