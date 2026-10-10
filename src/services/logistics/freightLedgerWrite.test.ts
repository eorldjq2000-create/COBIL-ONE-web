import { describe, it, expect } from 'vitest';
import { createFreightFakeDb } from './testing/freightFakeDb';
import { updateFreightCost, putParcelFreight } from './freightLedgerWrite';
import { closeFreightMonth } from './freightClose';

describe('freightLedgerWrite (DSP-I1b)', () => {
  const fixedNow = new Date('2026-10-15T10:00:00.000Z');
  const actor = { uid: 'u1', userData: { company_code: 'c1', branch_uid: 'B1', role: 'admin' } };
  const baseCost = {
    type: 'HIRED', vendor_name: '용차사', sheet_id: 's1', amount: 50000, billed_amount: 55000,
    confirmed: false, settle_month: '2026-10', memo: '메모1', branch_uid: 'B1',
    updated_at: new Date('2026-10-01'), updated_by: 'u_prev',
  };

  it('PATCH 정상: 필드별 수정 및 confirmed 전이(true->기록, 재전송->유지, false->null)', async () => {
    const db = createFreightFakeDb({ 'Companies/c1/FreightCosts/SHEET_s1': { ...baseCost } });
    const r1 = await updateFreightCost(db, 'c1', 'SHEET_s1', { amount: 60000 }, actor, { now: fixedNow });
    expect(r1).toEqual({ ok: true, id: 'SHEET_s1', amount: 60000, billed_amount: 55000, confirmed: false, memo: '메모1' });

    const r2 = await updateFreightCost(db, 'c1', 'SHEET_s1', { confirmed: true }, actor, { now: fixedNow });
    expect(r2.confirmed).toBe(true);
    const snap1 = db.store.get('Companies/c1/FreightCosts/SHEET_s1');
    expect(snap1.confirmed_by).toBe('u1');
    expect(snap1.confirmed_at).toEqual(fixedNow);

    const later = new Date('2026-10-15T11:00:00.000Z');
    await updateFreightCost(db, 'c1', 'SHEET_s1', { confirmed: true, memo: '  새메모  ' }, actor, { now: later });
    const snap2 = db.store.get('Companies/c1/FreightCosts/SHEET_s1');
    expect(snap2.confirmed_at).toEqual(fixedNow);
    expect(snap2.memo).toBe('새메모');

    await updateFreightCost(db, 'c1', 'SHEET_s1', { confirmed: false }, actor, { now: later });
    const snap3 = db.store.get('Companies/c1/FreightCosts/SHEET_s1');
    expect(snap3.confirmed_by).toBeNull();
    expect(snap3.confirmed_at).toBeNull();
  });

  it('거부 및 쓰기 0: 마감, 404, 격리, 알수없는필드, 빈본문, 금액/메모 변형', async () => {
    const seed = {
      'Companies/c1': { branch_isolation: true },
      'Companies/c1/FreightCosts/SHEET_s1': { ...baseCost, settle_month: '2026-09' },
      'Companies/c1/FreightCosts/SHEET_s2': { ...baseCost, branch_uid: 'B2' },
      'Companies/c2/FreightCosts/SHEET_c2': { ...baseCost },
      'Companies/c1/FreightMonthCloses/2026-09': { closed: true },
    };
    const db = createFreightFakeDb(seed);
    const branchActor = { uid: 'u2', userData: { company_code: 'c1', role: 'user', branch_uid: 'B1' } };

    await expect(updateFreightCost(db, 'c1', 'SHEET_s1', { amount: 1000 }, actor)).rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
    expect(db.writes.length).toBe(0);

    await expect(updateFreightCost(db, 'c1', 'SHEET_none', { amount: 1000 }, actor)).rejects.toMatchObject({ status: 404, code: 'COST_NOT_FOUND' });
    await expect(updateFreightCost(db, 'c1', 'SHEET_c2', { amount: 1000 }, actor)).rejects.toMatchObject({ status: 404, code: 'COST_NOT_FOUND' });
    await expect(updateFreightCost(db, 'c1', 'SHEET_s2', { amount: 1000 }, branchActor)).rejects.toMatchObject({ status: 404, code: 'COST_NOT_FOUND' });
    await expect(updateFreightCost(db, 'c1', 'SHEET_s2', {}, actor)).rejects.toMatchObject({ status: 400, code: 'NO_CHANGES' });
    await expect(updateFreightCost(db, 'c1', 'SHEET_s2', { settle_month: '2026-11' }, actor)).rejects.toMatchObject({ status: 400, code: 'UNKNOWN_FIELD' });
    await expect(updateFreightCost(db, 'c1', 'SHEET_s2', JSON.parse('{"__proto__":1,"amount":10}'), actor)).rejects.toMatchObject({ status: 400, code: 'UNKNOWN_FIELD' });

    for (const bad of [-1, 1_000_000_000, 100.5, NaN, Infinity, '1000', true, [], {}, undefined]) {
      await expect(updateFreightCost(db, 'c1', 'SHEET_s2', { amount: bad }, actor)).rejects.toMatchObject({ status: 400, code: 'AMOUNT_INVALID' });
    }
    await expect(updateFreightCost(db, 'c1', 'SHEET_s2', { memo: 'a'.repeat(201) }, actor)).rejects.toMatchObject({ status: 400, code: 'MEMO_INVALID' });
    await expect(updateFreightCost(db, 'c1', 'SHEET_s2', { memo: 5 }, actor)).rejects.toMatchObject({ status: 400, code: 'MEMO_INVALID' });
    await expect(updateFreightCost(db, 'c1', 'SHEET_s2', { confirmed: 'true' }, actor)).rejects.toMatchObject({ status: 400, code: 'CONFIRMED_INVALID' });
    expect(db.writes.length).toBe(0);
  });

  it('경계값 및 마감 월 문서 기준 판정: 9월 마감시 10월 문서 수정 가능, 10월 마감시 거부', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/FreightCosts/SHEET_s1': { ...baseCost, confirmed_by: undefined, amount: null },
      'Companies/c1/FreightMonthCloses/2026-09': { closed: true },
    });
    const r0 = await updateFreightCost(db, 'c1', 'SHEET_s1', { amount: 0 }, actor, { now: fixedNow });
    expect(r0.amount).toBe(0);
    const rMax = await updateFreightCost(db, 'c1', 'SHEET_s1', { amount: 999_999_999, memo: 'b'.repeat(200) }, actor, { now: fixedNow });
    expect(rMax.amount).toBe(999_999_999);
    expect(rMax.memo).toBe('b'.repeat(200));

    db.store.set('Companies/c1/FreightMonthCloses/2026-10', { closed: true });
    await expect(updateFreightCost(db, 'c1', 'SHEET_s1', { amount: 500 }, actor)).rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
  });

  it('putParcelFreight: 생성 및 갱신, 유효성 실패시 쓰기 0, waybills[0] 지원', async () => {
    const ship1 = {
      id: 'sh1', shipment_no: 'SH-01', carrier_name: 'CJ대한통운', tracking_number: '12345678',
      shipped_at: new Date('2026-10-10T05:00:00Z'), branch_uid: 'B1',
    };
    const db = createFreightFakeDb({ 'Companies/c1/Shipments/sh1': ship1 });

    const p1 = await putParcelFreight(db, 'c1', 'sh1', { amount: 3500 }, actor, { now: fixedNow });
    expect(p1).toEqual({ ok: true, id: 'PARCEL_sh1', amount: 3500 });
    const stored = db.store.get('Companies/c1/FreightCosts/PARCEL_sh1');
    expect(stored).toMatchObject({
      type: 'PARCEL', vendor_name: 'CJ대한통운', sheet_id: null, shipment_id: 'sh1',
      carrier_name: 'CJ대한통운', tracking_number: '12345678', tracking_norm: '12345678',
      amount: 3500, billed_amount: null, confirmed: false, confirmed_by: null, confirmed_at: null,
      settle_month: '2026-10', memo: '', branch_uid: 'B1', updated_by: 'u1',
    });
    for (const [k, v] of Object.entries(stored)) {
      expect(v, `field ${k} should not be undefined`).not.toBeUndefined();
    }

    const p2 = await putParcelFreight(db, 'c1', 'sh1', { amount: 4000 }, actor, { now: fixedNow });
    expect(p2.amount).toBe(4000);
    expect(db.store.get('Companies/c1/FreightCosts/PARCEL_sh1').amount).toBe(4000);

    const shipWaybillOnly = {
      id: 'sh2', shipment_no: 'SH-02', carrier_name: '', tracking_number: '',
      waybills: [{ tracking_number: '98765432' }], shipped_at: new Date('2026-10-10T05:00:00Z'),
    };
    db.store.set('Companies/c1/Shipments/sh2', shipWaybillOnly);
    const p3 = await putParcelFreight(db, 'c1', 'sh2', { amount: 3000 }, actor, { now: fixedNow });
    expect(p3.id).toBe('PARCEL_sh2');
    expect(db.store.get('Companies/c1/FreightCosts/PARCEL_sh2').tracking_number).toBe('98765432');

    const dbFail = createFreightFakeDb({
      'Companies/c1/Shipments/no_track': { id: 'no_track', shipped_at: new Date('2026-10-10') },
      'Companies/c1/Shipments/not_shipped': { id: 'not_shipped', tracking_number: '12345678' },
      'Companies/c1/Shipments/closed_ship': { ...ship1, id: 'closed_ship' },
      'Companies/c1/FreightMonthCloses/2026-10': { closed: true },
    });
    await expect(putParcelFreight(dbFail, 'c1', 'no_track', { amount: 1000 }, actor)).rejects.toMatchObject({ status: 409, code: 'NO_TRACKING' });
    await expect(putParcelFreight(dbFail, 'c1', 'not_shipped', { amount: 1000 }, actor)).rejects.toMatchObject({ status: 409, code: 'NOT_SHIPPED' });
    await expect(putParcelFreight(dbFail, 'c1', 'missing', { amount: 1000 }, actor)).rejects.toMatchObject({ status: 404, code: 'SHIPMENT_NOT_FOUND' });
    await expect(putParcelFreight(dbFail, 'c1', 'closed_ship', { amount: 1000 }, actor)).rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
    expect(dbFail.writes.length).toBe(0);
  });

  it('경합: Promise.all([putParcelFreight, closeFreightMonth]) 일관성', async () => {
    const ship = {
      id: 'sh_race', shipment_no: 'SH-RACE', carrier_name: '한진택배', tracking_number: '12345678',
      shipped_at: new Date('2026-10-10T05:00:00Z'), branch_uid: 'B1',
    };
    const db = createFreightFakeDb({
      'Companies/c1/Shipments/sh_race': ship,
      'Companies/c1/FreightCosts/PARCEL_sh_race': {
        type: 'PARCEL', vendor_name: '한진택배', sheet_id: null, shipment_id: 'sh_race',
        carrier_name: '한진택배', tracking_number: '12345678', amount: 3000, billed_amount: 3200,
        confirmed: true, settle_month: '2026-10', memo: '', branch_uid: 'B1',
      },
    });

    const results = await Promise.allSettled([
      putParcelFreight(db, 'c1', 'sh_race', { amount: 5000 }, actor, { now: fixedNow }),
      closeFreightMonth(db, 'c1', '2026-10', actor, { now: fixedNow }),
    ]);

    const putRes = results[0];
    const closeRes = results[1];
    expect(closeRes.status).toBe('fulfilled');

    if (putRes.status === 'fulfilled') {
      const snap = db.store.get('Companies/c1/FreightCosts/PARCEL_sh_race');
      expect(snap.amount).toBe(5000);
      const closeDoc = db.store.get('Companies/c1/FreightMonthCloses/2026-10');
      const vendorRow = closeDoc.totals_snapshot.find((r: any) => r.vendor === '한진택배');
      expect(vendorRow.ledger_sum).toBe(5000);
    } else {
      expect((putRes as any).reason).toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
      const snap = db.store.get('Companies/c1/FreightCosts/PARCEL_sh_race');
      expect(snap.amount).toBe(3000);
    }
  });
});
