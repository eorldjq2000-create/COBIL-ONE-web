import { describe, it, expect } from 'vitest';
import { cancelDispatchSheet } from './dispatchEnd';
import { createDispatchFakeDb } from './testing/dispatchFakeDb';

describe('cancelDispatchSheet', () => {
  const actor = { uid: 'u_admin', userData: { company_code: 'COMP_A', branch_code: 'HQ', name: '관리자' } };
  const fixedNow = new Date('2026-10-10T05:00:00.000Z');

  function makeSeed(opts: { sheetStatus?: string; stops?: any[]; monthClosed?: boolean; orphanShipment?: boolean } = {}) {
    const stops = opts.stops ?? [
      { seq: 1, shipment_id: 'sh_1', status: 'PENDING', address: '서울 1' },
      { seq: 2, shipment_id: 'sh_2', status: 'PENDING', address: '서울 2' },
    ];
    const store: Record<string, any> = {
      'Companies/COMP_A': { company_name: '회사A' },
      'Companies/COMP_A/DispatchSheets/sheet_1': {
        id: 'sheet_1', company_code: 'COMP_A', status: opts.sheetStatus ?? 'RELEASED',
        date: '2026-10-10', version: 1, driver_link_id: 'link_1', stops,
      },
      'DriverLinks/link_1': {
        id: 'link_1', company_code: 'COMP_A', sheet_id: 'sheet_1', state: 'ACTIVE', pre_epoch: 0,
      },
      'Companies/COMP_A/FreightCosts/SHEET_sheet_1': { sheet_id: 'sheet_1', amount: 50000 },
      'Companies/COMP_A/Shipments/sh_1': { id: 'sh_1', dispatch_sheet_id: 'sheet_1' },
    };
    if (opts.orphanShipment) {
      store['Companies/COMP_A/Shipments/sh_2'] = { id: 'sh_2', dispatch_sheet_id: 'sheet_OTHER' };
    } else {
      store['Companies/COMP_A/Shipments/sh_2'] = { id: 'sh_2', dispatch_sheet_id: 'sheet_1' };
    }
    if (opts.monthClosed) {
      store['Companies/COMP_A/FreightMonthCloses/2026-10'] = { closed: true };
    }
    return store;
  }

  it('정상: 출하 2건 null, 링크 CANCEL 회수(pre_epoch+1), 운임 삭제, 배차표 CANCELED(version+1)', async () => {
    const db = createDispatchFakeDb(makeSeed());
    const res = await cancelDispatchSheet(db, 'COMP_A', 'sheet_1', { reason: '기상 악화로 취소' }, actor, { now: fixedNow });
    expect(res).toEqual({ id: 'sheet_1', status: 'CANCELED', version: 2 });

    expect(db.store.get('Companies/COMP_A/Shipments/sh_1').dispatch_sheet_id).toBeNull();
    expect(db.store.get('Companies/COMP_A/Shipments/sh_2').dispatch_sheet_id).toBeNull();

    const link = db.store.get('DriverLinks/link_1');
    expect(link.state).toBe('REVOKED');
    expect(link.revoked_reason).toBe('CANCEL');
    expect(link.pre_epoch).toBe(1);

    const sheet = db.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    expect(sheet.status).toBe('CANCELED');
    expect(sheet.cancel_reason).toBe('기상 악화로 취소');
    expect(sheet.version).toBe(2);
    expect(sheet.driver_link_id).toBe('link_1');

    expect(db.store.has('Companies/COMP_A/FreightCosts/SHEET_sheet_1')).toBe(false);
    expect(db.writes.map(w => w.type)).toEqual(['update', 'update', 'update', 'update', 'delete', 'set']);
  });

  it('거부: DRAFT, DONE, CANCELED 는 INVALID_STATUS (쓰기 0)', async () => {
    for (const st of ['DRAFT', 'DONE', 'CANCELED']) {
      const db = createDispatchFakeDb(makeSeed({ sheetStatus: st }));
      await expect(cancelDispatchSheet(db, 'COMP_A', 'sheet_1', { reason: '사유' }, actor, { now: fixedNow }))
        .rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });
      expect(db.writes.length).toBe(0);
    }
  });

  it('거부: DONE 정차, FAILED 정차, 되돌린 정차(first_done_at 있음)는 HAS_COMPLETED_STOPS', async () => {
    const cases = [
      [{ seq: 1, shipment_id: 'sh_1', status: 'DONE' }],
      [{ seq: 1, shipment_id: 'sh_1', status: 'FAILED' }],
      [{ seq: 1, shipment_id: 'sh_1', status: 'PENDING', first_done_at: 12345678 }],
    ];
    for (const stops of cases) {
      const db = createDispatchFakeDb(makeSeed({ stops }));
      await expect(cancelDispatchSheet(db, 'COMP_A', 'sheet_1', { reason: '사유' }, actor, { now: fixedNow }))
        .rejects.toMatchObject({ status: 409, code: 'HAS_COMPLETED_STOPS' });
      expect(db.writes.length).toBe(0);
    }
  });

  it('거부: 마감 월(MONTH_CLOSED), 사유 유효성(REASON_REQUIRED, 1자/200자 통과), UNKNOWN_FIELD, 404', async () => {
    const dbClose = createDispatchFakeDb(makeSeed({ monthClosed: true }));
    await expect(cancelDispatchSheet(dbClose, 'COMP_A', 'sheet_1', { reason: '사유' }, actor, { now: fixedNow }))
      .rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });

    const dbEmpty = createDispatchFakeDb(makeSeed());
    for (const invalid of ['', '   ', 'a'.repeat(201), 12345]) {
      await expect(cancelDispatchSheet(dbEmpty, 'COMP_A', 'sheet_1', { reason: invalid as any }, actor, { now: fixedNow }))
        .rejects.toMatchObject({ status: 400, code: 'REASON_REQUIRED' });
    }
    // 경계값 1자, 200자 통과
    const db1 = createDispatchFakeDb(makeSeed());
    await expect(cancelDispatchSheet(db1, 'COMP_A', 'sheet_1', { reason: 'A' }, actor, { now: fixedNow })).resolves.toMatchObject({ status: 'CANCELED' });
    const db200 = createDispatchFakeDb(makeSeed());
    await expect(cancelDispatchSheet(db200, 'COMP_A', 'sheet_1', { reason: 'A'.repeat(200) }, actor, { now: fixedNow })).resolves.toMatchObject({ status: 'CANCELED' });

    const dbUnk = createDispatchFakeDb(makeSeed());
    await expect(cancelDispatchSheet(dbUnk, 'COMP_A', 'sheet_1', { reason: '취소', extra: 1 }, actor, { now: fixedNow }))
      .rejects.toMatchObject({ status: 400, code: 'UNKNOWN_FIELD' });

    const db404 = createDispatchFakeDb(makeSeed());
    await expect(cancelDispatchSheet(db404, 'COMP_A', 'not_found', { reason: '취소' }, actor, { now: fixedNow }))
      .rejects.toMatchObject({ status: 404, code: 'SHEET_NOT_FOUND' });
  });

  it('출하 문서가 없거나 다른 배차표 가리키면 해당 출하 건너뛰고 정상 처리', async () => {
    const seed = makeSeed({ orphanShipment: true });
    delete seed['Companies/COMP_A/Shipments/sh_1']; // sh_1 삭제
    const db = createDispatchFakeDb(seed);
    const res = await cancelDispatchSheet(db, 'COMP_A', 'sheet_1', { reason: '취소' }, actor, { now: fixedNow });
    expect(res.status).toBe('CANCELED');
    expect(db.store.get('Companies/COMP_A/Shipments/sh_2').dispatch_sheet_id).toBe('sheet_OTHER');
    expect(db.writes.some(w => w.path.includes('Shipments'))).toBe(false);
  });
});
