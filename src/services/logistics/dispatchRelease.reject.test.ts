import { describe, it, expect, vi, beforeEach } from 'vitest';
import { releaseDispatchSheet } from './dispatchRelease';
import { createDispatchFakeDb } from './testing/dispatchFakeDb';
import { sendLinkSms } from './driverLinkSms';

vi.mock('./driverLinkSms', () => ({
  sendLinkSms: vi.fn(),
}));

describe('releaseDispatchSheet - 거부 및 경합', () => {
  const actor = { uid: 'u1', userData: { company_code: 'c1', branch_uid: 'B1', role: 'user' } };
  const baseDeps = { baseUrl: 'https://cobil.kr', smsMode: 'off' as const, now: new Date('2026-10-09T08:00:00Z') };

  function buildValidFixture(): Record<string, any> {
    return {
      'Companies/c1/DispatchSheets/s1': {
        id: 's1', date: '2026-10-09', version: 1, status: 'DRAFT', branch_uid: 'B1',
        vehicle_snapshot: { ownership: 'OWN' },
        driver_snapshot: { name: '기사', phone: '01011112222' },
        stops: [{ shipment_id: 'sh1', address: '서울 강남구', seq: 1 }],
      },
      'Companies/c1/Shipments/sh1': {
        id: 'sh1', shipment_no: 'SH-1', dispatch_sheet_id: 's1', status: 'SHIPPED',
      },
      'Companies/c1/Drivers/d1': {
        id: 'd1', name: '기사', phone: '01011112222', is_active: true, branch_uid: 'B1',
      },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendLinkSms).mockResolvedValue({ sms: 'SENT' });
  });

  async function testReject(initialData: Record<string, any>, input: any, expected: any, customActor: any = actor) {
    vi.mocked(sendLinkSms).mockClear();
    const db = createDispatchFakeDb(initialData);
    const storeBefore = structuredClone(Array.from(db.store.entries()));
    await expect(releaseDispatchSheet(db, 'c1', 's1', input, customActor, baseDeps)).rejects.toMatchObject(expected);
    expect(Array.from(db.store.entries())).toEqual(storeBefore);
    expect(db.writes.length).toBe(0);
    expect(sendLinkSms).not.toHaveBeenCalled();
  }

  it('입력 유효성 거부: UNKNOWN_FIELD, VERSION_REQUIRED, HIRED_AMOUNT_NOT_ALLOWED, DRIVER_INPUT_CONFLICT', async () => {
    const valid = buildValidFixture();
    await testReject(valid, { version: 1, company_code: 'c1' }, { status: 400, code: 'UNKNOWN_FIELD' });
    for (const v of [undefined, '1' as any, 0, 1.5]) {
      await testReject(valid, { version: v }, { status: 400, code: 'VERSION_REQUIRED' });
    }
    await testReject(valid, { version: 1, hired_amount: 10000 }, { status: 400, code: 'HIRED_AMOUNT_NOT_ALLOWED' });
    await testReject(valid, { version: 1, driver_id: 'd1', driver: { name: '기사', phone: '01011112222' } }, {
      status: 400, code: 'DRIVER_INPUT_CONFLICT',
    });
    for (const p of ['0212345678', '010123', '+821012345678']) {
      await testReject(valid, { version: 1, driver: { name: '기사', phone: p } }, { status: 400 });
    }
  });

  it('상태 거부: VERSION_CONFLICT, ALREADY_RELEASED, INVALID_STATUS(DONE, CANCELED), NO_STOPS, ADDRESS_MISSING', async () => {
    const valid = buildValidFixture();
    await testReject(valid, { version: 2 }, { status: 409, code: 'VERSION_CONFLICT' });

    const fRel = buildValidFixture();
    fRel['Companies/c1/DispatchSheets/s1'].status = 'RELEASED';
    await testReject(fRel, { version: 1 }, { status: 409, code: 'ALREADY_RELEASED' });

    for (const st of ['DONE', 'CANCELED']) {
      const fStatus = buildValidFixture();
      fStatus['Companies/c1/DispatchSheets/s1'].status = st;
      await testReject(fStatus, { version: 1 }, { status: 409, code: 'INVALID_STATUS' });
    }

    const fNoStops = buildValidFixture();
    fNoStops['Companies/c1/DispatchSheets/s1'].stops = [];
    await testReject(fNoStops, { version: 1 }, { status: 400, code: 'NO_STOPS' });

    for (const badAddr of ['', '   ', undefined]) {
      const fAddr = buildValidFixture();
      fAddr['Companies/c1/DispatchSheets/s1'].stops = [{ shipment_id: 'sh1', address: badAddr as any, seq: 1 }];
      await testReject(fAddr, { version: 1 }, { status: 400, code: 'ADDRESS_MISSING' });
    }
  });

  it('마감·출하 거부: MONTH_CLOSED, STOP_REMOVED, STOP_MISMATCH, NOT_CONFIRMED (READY 출하 수집)', async () => {
    const fClosed = buildValidFixture();
    fClosed['Companies/c1/FreightMonthCloses/2026-10'] = { closed: true };
    await testReject(fClosed, { version: 1 }, { status: 409, code: 'MONTH_CLOSED' });

    // 다음 달 마감만 있는 경우 정상 통과
    const fNextClosed = buildValidFixture();
    fNextClosed['Companies/c1/FreightMonthCloses/2026-09'] = { closed: true };
    const dbNext = createDispatchFakeDb(fNextClosed);
    await expect(releaseDispatchSheet(dbNext, 'c1', 's1', { version: 1 }, actor, baseDeps)).resolves.toBeDefined();

    const fNoShip = buildValidFixture();
    delete (fNoShip as any)['Companies/c1/Shipments/sh1'];
    await testReject(fNoShip, { version: 1 }, { status: 409, code: 'STOP_REMOVED' });

    const fMis = buildValidFixture();
    fMis['Companies/c1/Shipments/sh1'].dispatch_sheet_id = 'other_sheet';
    await testReject(fMis, { version: 1 }, { status: 409, code: 'STOP_MISMATCH' });

    const fReady = buildValidFixture();
    fReady['Companies/c1/DispatchSheets/s1'].stops = [
      { shipment_id: 'sh1', address: '주소1', seq: 1 },
      { shipment_id: 'sh2', address: '주소2', seq: 2 },
      { shipment_id: 'sh3', address: '주소3', seq: 3 },
    ];
    fReady['Companies/c1/Shipments/sh2'] = { id: 'sh2', shipment_no: 'SH-02', dispatch_sheet_id: 's1', status: 'READY' };
    fReady['Companies/c1/Shipments/sh3'] = { id: 'sh3', shipment_no: 'SH-03', dispatch_sheet_id: 's1', status: 'READY' };
    await testReject(fReady, { version: 1 }, {
      status: 409, code: 'NOT_CONFIRMED', details: { shipment_nos: ['SH-02', 'SH-03'] },
    });
  });

  it('기사·권한 거부: SHEET/ID 404/409, 다른 지점/회사 404', async () => {
    const fNoDriver = buildValidFixture();
    fNoDriver['Companies/c1/DispatchSheets/s1'].driver_snapshot = null as any;
    await testReject(fNoDriver, { version: 1 }, { status: 400, code: 'DRIVER_REQUIRED' });

    const valid = buildValidFixture();
    await testReject(valid, { version: 1, driver_id: 'nonexistent' }, { status: 404, code: 'DRIVER_NOT_FOUND' });

    const fInactive = buildValidFixture();
    fInactive['Companies/c1/Drivers/d1'].is_active = false;
    await testReject(fInactive, { version: 1, driver_id: 'd1' }, { status: 409, code: 'DRIVER_INACTIVE' });

    // 지점 격리(branch_isolation) 켠 회사에서 다른 지점 배차표
    const fBranch = buildValidFixture();
    fBranch['Companies/c1'] = { branch_isolation: true };
    fBranch['Companies/c1/DispatchSheets/s1'].branch_uid = 'OTHER_BRANCH';
    await testReject(fBranch, { version: 1 }, { status: 404, code: 'SHEET_NOT_FOUND' });

    // 없는 배차표 404
    const dbEmpty = createDispatchFakeDb({});
    await expect(releaseDispatchSheet(dbEmpty, 'c1', 's999', { version: 1 }, actor, baseDeps)).rejects.toMatchObject({
      status: 404, code: 'SHEET_NOT_FOUND',
    });
  });

  it('동시성 경합: 2개 호출 시 하나만 성공하고 다른 하나는 ALREADY_RELEASED, 문자/운임 1회', async () => {
    const db = createDispatchFakeDb(buildValidFixture());
    const call1 = releaseDispatchSheet(db, 'c1', 's1', { version: 1 }, actor, baseDeps);
    const call2 = releaseDispatchSheet(db, 'c1', 's1', { version: 1 }, actor, baseDeps);

    const results = await Promise.allSettled([call1, call2]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      status: 409, code: 'ALREADY_RELEASED',
    });
    expect(sendLinkSms).toHaveBeenCalledTimes(1);
    const freightCount = Array.from(db.store.keys()).filter((k) => k.startsWith('Companies/c1/FreightCosts/')).length;
    expect(freightCount).toBe(1);
  });

  it('사이 커밋: 첫 호출 완료 후 같은 version(1)으로 재호출 시 ALREADY_RELEASED 발생', async () => {
    const db = createDispatchFakeDb(buildValidFixture());
    const res1 = await releaseDispatchSheet(db, 'c1', 's1', { version: 1 }, actor, baseDeps);
    expect(res1.status).toBe('RELEASED');

    // 첫 호출이 RELEASED로 상태를 바꿨으므로 status === 'RELEASED' 검사에 의해 ALREADY_RELEASED가 발생한다
    await expect(
      releaseDispatchSheet(db, 'c1', 's1', { version: 1 }, actor, baseDeps)
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_RELEASED' });
  });
});
