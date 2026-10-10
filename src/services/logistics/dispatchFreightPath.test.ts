import { describe, it, expect, vi, beforeEach } from 'vitest';
import { releaseDispatchSheet } from './dispatchRelease';
import { cancelDispatchSheet } from './dispatchEnd';
import { createDispatchFakeDb } from './testing/dispatchFakeDb';
import { sendLinkSms } from './driverLinkSms';

vi.mock('./driverLinkSms', () => ({
  sendLinkSms: vi.fn(),
}));

describe('DSP-C-F1 dispatchFreightPath - 운임 및 마감 회사 하위 경로 검증', () => {
  const fixedNow = new Date('2026-10-10T12:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendLinkSms).mockResolvedValue({ sms: 'SENT' });
  });

  function buildReleaseFixture(cc: string, sheetId: string, date: string) {
    return {
      [`Companies/${cc}/DispatchSheets/${sheetId}`]: {
        id: sheetId, company_code: cc, date, version: 1, status: 'DRAFT', branch_uid: 'B1',
        vehicle_snapshot: { ownership: 'OWN', plate_no: '11가1111' },
        driver_id: 'd1', driver_snapshot: { name: '원래기사', phone: '01011112222' },
        stops: [{ shipment_id: `sh_${sheetId}`, address: '서울시 강남구', seq: 1 }],
        hired_amount: null,
      },
      [`Companies/${cc}/Shipments/sh_${sheetId}`]: {
        id: `sh_${sheetId}`, shipment_no: `SH-${sheetId}`, dispatch_sheet_id: sheetId, status: 'SHIPPED',
      },
      [`Companies/${cc}/Drivers/d1`]: {
        id: 'd1', name: '기존기사', phone: '01012345678', is_active: true, branch_uid: 'B1',
      },
    };
  }

  function buildCancelFixture(cc: string, sheetId: string, date: string) {
    return {
      [`Companies/${cc}`]: { company_name: `회사_${cc}` },
      [`Companies/${cc}/DispatchSheets/${sheetId}`]: {
        id: sheetId, company_code: cc, status: 'RELEASED',
        date, version: 1, driver_link_id: `link_${sheetId}`,
        stops: [{ shipment_id: `sh_${sheetId}`, status: 'PENDING' }],
      },
      [`DriverLinks/link_${sheetId}`]: {
        id: `link_${sheetId}`, company_code: cc, sheet_id: sheetId, state: 'ACTIVE', pre_epoch: 0,
      },
      [`Companies/${cc}/FreightCosts/SHEET_${sheetId}`]: { sheet_id: sheetId, amount: 50000 },
      [`Companies/${cc}/Shipments/sh_${sheetId}`]: { id: `sh_${sheetId}`, dispatch_sheet_id: sheetId },
    };
  }

  it('출발: c1 출발 시 Companies/c1/FreightCosts/SHEET_s1 에 생성되고 루트 키는 0개', async () => {
    const seed = buildReleaseFixture('c1', 's1', '2026-10-10');
    const db = createDispatchFakeDb(seed);
    const actor = { uid: 'u1', userData: { company_code: 'c1', branch_code: 'HQ', name: '담당자' } };
    const res = await releaseDispatchSheet(db, 'c1', 's1', { version: 1 }, actor, { baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow });
    expect(res.status).toBe('RELEASED');

    expect(db.store.has('Companies/c1/FreightCosts/SHEET_s1')).toBe(true);
    const rootFreight = Array.from(db.store.keys()).filter((k) => k.startsWith('FreightCosts/') || k.startsWith('FreightMonthCloses/'));
    expect(rootFreight.length).toBe(0);
  });

  it('회사 격리: c2 월 마감 시 c1 의 2026-10 출발 성공, c1 월 마감 시 c1 출발 MONTH_CLOSED 409 및 쓰기 0', async () => {
    const actor = { uid: 'u1', userData: { company_code: 'c1', branch_code: 'HQ', name: '담당자' } };
    const seedC2Closed = {
      ...buildReleaseFixture('c1', 's1', '2026-10-10'),
      'Companies/c2/FreightMonthCloses/2026-10': { closed: true },
    };
    const db1 = createDispatchFakeDb(seedC2Closed);
    await expect(releaseDispatchSheet(db1, 'c1', 's1', { version: 1 }, actor, { baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow })).resolves.toMatchObject({ status: 'RELEASED' });

    const seedC1Closed = {
      ...buildReleaseFixture('c1', 's1', '2026-10-10'),
      'Companies/c1/FreightMonthCloses/2026-10': { closed: true },
    };
    const db2 = createDispatchFakeDb(seedC1Closed);
    await expect(releaseDispatchSheet(db2, 'c1', 's1', { version: 1 }, actor, { baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow }))
      .rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
    expect(db2.writes.length).toBe(0);
  });

  it('취소: c1 취소가 c1 운임만 지우고 c2 운임 보존, c2 마감 시 c1 취소 성공, c1 마감 시 MONTH_CLOSED 및 쓰기 0', async () => {
    const actor = { uid: 'u1', userData: { company_code: 'c1', branch_code: 'HQ', name: '담당자' } };
    const multiSeed = {
      ...buildCancelFixture('c1', 'sheet_same', '2026-10-10'),
      ...buildCancelFixture('c2', 'sheet_same', '2026-10-10'),
    };
    const db1 = createDispatchFakeDb(multiSeed);
    await cancelDispatchSheet(db1, 'c1', 'sheet_same', { reason: '취소' }, actor, { now: fixedNow });
    expect(db1.store.has('Companies/c1/FreightCosts/SHEET_sheet_same')).toBe(false);
    expect(db1.store.has('Companies/c2/FreightCosts/SHEET_sheet_same')).toBe(true);

    const seedC2Closed = {
      ...buildCancelFixture('c1', 'sheet_1', '2026-10-10'),
      'Companies/c2/FreightMonthCloses/2026-10': { closed: true },
    };
    const db2 = createDispatchFakeDb(seedC2Closed);
    await expect(cancelDispatchSheet(db2, 'c1', 'sheet_1', { reason: '취소' }, actor, { now: fixedNow })).resolves.toMatchObject({ status: 'CANCELED' });

    const seedC1Closed = {
      ...buildCancelFixture('c1', 'sheet_1', '2026-10-10'),
      'Companies/c1/FreightMonthCloses/2026-10': { closed: true },
    };
    const db3 = createDispatchFakeDb(seedC1Closed);
    await expect(cancelDispatchSheet(db3, 'c1', 'sheet_1', { reason: '취소' }, actor, { now: fixedNow }))
      .rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
    expect(db3.writes.length).toBe(0);
  });

  it('변형 입력: date(10-31, 11-01, 12-31)별 settle_month(2026-10, 11, 12) 및 마감 조회 경로 일치', async () => {
    const actor = { uid: 'u1', userData: { company_code: 'c1', branch_code: 'HQ', name: '담당자' } };
    const cases = [
      { date: '2026-10-31', expectedMonth: '2026-10', id: 's_end10' },
      { date: '2026-11-01', expectedMonth: '2026-11', id: 's_start11' },
      { date: '2026-12-31', expectedMonth: '2026-12', id: 's_end12' },
    ];

    for (const tc of cases) {
      const db = createDispatchFakeDb(buildReleaseFixture('c1', tc.id, tc.date));
      await releaseDispatchSheet(db, 'c1', tc.id, { version: 1 }, actor, { baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow });
      const snap = await db.collection('Companies').doc('c1').collection('FreightCosts').doc(`SHEET_${tc.id}`).get();
      expect(snap.data().settle_month).toBe(tc.expectedMonth);

      const closedSeed = {
        ...buildReleaseFixture('c1', tc.id, tc.date),
        [`Companies/c1/FreightMonthCloses/${tc.expectedMonth}`]: { closed: true },
      };
      const dbClosed = createDispatchFakeDb(closedSeed);
      await expect(releaseDispatchSheet(dbClosed, 'c1', tc.id, { version: 1 }, actor, { baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow }))
        .rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
    }
  });
});
