import { describe, it, expect } from 'vitest';
import { createFreightFakeDb } from './testing/freightFakeDb';
import { listFreight, primaryTracking } from './freightLedgerRead';

describe('freightLedgerRead', () => {
  const actor = { uid: 'u1', userData: { company_code: 'c1', role: 'admin', branch_uid: 'b1' } };

  it('tests primaryTracking extraction', () => {
    expect(primaryTracking({ tracking_number: '123' })).toBe('123');
    expect(primaryTracking({ waybills: [{ tracking_number: '456' }] })).toBe('456');
    expect(primaryTracking({})).toBe('');
  });

  it('lists HIRED and OWN rows with sheet fields, stops (DONE only), and sorting', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/FreightCosts/SHEET_s2': {
        settle_month: '2026-10', type: 'HIRED', sheet_id: 's2', amount: 1000, billed_amount: 1200,
        confirmed: true, memo: '메모2', vendor_name: 'B운수', branch_uid: 'b1',
      },
      'Companies/c1/FreightCosts/SHEET_s1': {
        settle_month: '2026-10', type: 'HIRED', sheet_id: 's1', amount: 2000, billed_amount: null,
        confirmed: false, memo: '메모1', vendor_name: 'A운수', branch_uid: 'b1',
      },
      'Companies/c1/FreightCosts/SHEET_missing_sheet': {
        settle_month: '2026-10', type: 'HIRED', sheet_id: 's_unknown', amount: 3000, billed_amount: null,
        confirmed: false, memo: '', vendor_name: 'C운수', branch_uid: 'b1',
      },
      'Companies/c1/FreightCosts/SHEET_own': {
        settle_month: '2026-10', type: 'OWN', sheet_id: 's_own', amount: 500, billed_amount: null,
        confirmed: true, memo: '자차', vendor_name: null, branch_uid: 'b1',
      },
      'Companies/c1/DispatchSheets/s1': {
        date: '2026-10-01', sheet_no: 'DS-261001-0001', branch_uid: 'b1',
        vehicle_snapshot: { plate_no: '서울12가1111' }, stops: [{ status: 'DONE' }, { status: 'PENDING' }],
      },
      'Companies/c1/DispatchSheets/s2': {
        date: '2026-10-02', sheet_no: 'DS-261002-0001', branch_uid: 'b1',
        vehicle_snapshot: { plate_no: '서울12가2222' }, stops: [{ status: 'DONE' }],
      },
      'Companies/c1/DispatchSheets/s_own': {
        date: '2026-10-03', sheet_no: 'DS-261003-0001', branch_uid: 'b1',
        vehicle_snapshot: { plate_no: '자차1호' },
        stops: [{ status: 'DONE' }, { status: 'SKIPPED' }, { status: 'REVERTED' }],
      },
    });

    const hiredRes = await listFreight(db, 'c1', { month: '2026-10', type: 'HIRED' }, actor);
    expect(hiredRes.rows).toHaveLength(3);
    expect(hiredRes.rows[0].sheet_no).toBe('DS-261001-0001');
    expect(hiredRes.rows[1].sheet_no).toBe('DS-261002-0001');
    expect(hiredRes.rows[1].diff).toBe(200);
    // Missing sheet in DB leaves sheet fields as null while row remains
    expect(hiredRes.rows[2].sheet_no).toBeNull();
    expect(hiredRes.rows[2].stop_total).toBeNull();

    // Check OWN stop counts: DONE only, SKIPPED/REVERTED excluded
    const ownRes = await listFreight(db, 'c1', { month: '2026-10', type: 'OWN' }, actor);
    expect(ownRes.rows).toHaveLength(1);
    expect(ownRes.rows[0].stop_total).toBe(3);
    expect(ownRes.rows[0].stop_done).toBe(1);
  });

  it('lists PARCEL rows, handling shipments with/without tracking, unlinked costs, and sorting', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/Shipments/ship1': {
        shipped_at: new Date('2026-10-05T01:00:00.000Z'), shipment_no: 'SH-01', client_name: '고객A',
        tracking_number: 'TRK01', carrier_name: 'CJ', branch_uid: 'b1',
      },
      'Companies/c1/Shipments/ship2': {
        shipped_at: new Date('2026-10-06T01:00:00.000Z'), shipment_no: 'SH-02', client_name: '고객B',
        waybills: [{ tracking_number: 'TRK02' }], carrier_name: '한진', branch_uid: 'b1',
      },
      'Companies/c1/Shipments/ship_no_tracking': {
        shipped_at: new Date('2026-10-07T01:00:00.000Z'), shipment_no: 'SH-03', client_name: '고객C',
        branch_uid: 'b1',
      },
      'Companies/c1/FreightCosts/PARCEL_ship1': {
        settle_month: '2026-10', type: 'PARCEL', shipment_id: 'ship1', amount: 3000, billed_amount: 3200,
        confirmed: true, memo: '택배비', branch_uid: 'b1',
      },
    });

    const res = await listFreight(db, 'c1', { month: '2026-10', type: 'PARCEL' }, actor);
    // ship_no_tracking excluded
    expect(res.rows).toHaveLength(2);
    // ship1 has linked cost
    expect(res.rows[0].shipment_id).toBe('ship1');
    expect(res.rows[0].amount).toBe(3000);
    expect(res.rows[0].diff).toBe(200);
    expect(res.rows[0].confirmed).toBe(true);
    // ship2 has no freight cost doc yet -> amount is null, confirmed false, memo ''
    expect(res.rows[1].shipment_id).toBe('ship2');
    expect(res.rows[1].amount).toBeNull();
    expect(res.rows[1].diff).toBeNull();
    expect(res.rows[1].confirmed).toBe(false);
    expect(res.rows[1].memo).toBe('');
  });

  it('strictly handles KST month boundaries for parcel shipments (N-1, N, N+1)', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/Shipments/s_before': {
        shipped_at: new Date('2026-09-30T14:59:59.999Z'), tracking_number: 'T1', branch_uid: 'b1',
      },
      'Companies/c1/Shipments/s_start': {
        shipped_at: new Date('2026-09-30T15:00:00.000Z'), tracking_number: 'T2', branch_uid: 'b1',
      },
      'Companies/c1/Shipments/s_end': {
        shipped_at: new Date('2026-10-31T14:59:59.999Z'), tracking_number: 'T3', branch_uid: 'b1',
      },
      'Companies/c1/Shipments/s_after': {
        shipped_at: new Date('2026-10-31T15:00:00.000Z'), tracking_number: 'T4', branch_uid: 'b1',
      },
    });

    const res = await listFreight(db, 'c1', { month: '2026-10', type: 'PARCEL' }, actor);
    const ids = res.rows.map((r: any) => r.shipment_id);
    expect(ids).toContain('s_start');
    expect(ids).toContain('s_end');
    expect(ids).not.toContain('s_before');
    expect(ids).not.toContain('s_after');
  });

  it('enforces branch isolation and company boundaries', async () => {
    const db = createFreightFakeDb({
      'Companies/c1': { branch_isolation: true },
      'Companies/c1/FreightCosts/fc_b1': {
        settle_month: '2026-10', type: 'HIRED', amount: 100, branch_uid: 'b1',
      },
      'Companies/c1/FreightCosts/fc_b2': {
        settle_month: '2026-10', type: 'HIRED', amount: 200, branch_uid: 'b2',
      },
      'Companies/c2/FreightCosts/fc_other': {
        settle_month: '2026-10', type: 'HIRED', amount: 300, branch_uid: 'b1',
      },
    });

    const branchActor = { uid: 'u2', userData: { company_code: 'c1', role: 'user', branch_uid: 'b1' } };
    const res = await listFreight(db, 'c1', { month: '2026-10', type: 'HIRED' }, branchActor);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].id).toBe('fc_b1');
  });

  it('populates closed metadata when month is closed, and rejects invalid inputs with 0 writes', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/FreightMonthCloses/2026-10': {
        closed_at: 1700000000000, closed_by: 'u_admin', closed_by_name: '홍길동',
      },
    });

    const res = await listFreight(db, 'c1', { month: '2026-10', type: 'HIRED' }, actor);
    expect(res.closed).toEqual({
      closed_at: 1700000000000, closed_by: 'u_admin', closed_by_name: '홍길동',
    });

    await expect(listFreight(db, 'c1', { month: 'invalid', type: 'HIRED' }, actor)).rejects.toMatchObject({
      status: 400, code: 'INVALID_MONTH',
    });
    await expect(listFreight(db, 'c1', { month: '2026-10', type: 'UNKNOWN' }, actor)).rejects.toMatchObject({
      status: 400, code: 'INVALID_TYPE',
    });
    expect(db.writes).toHaveLength(0);
  });
});
