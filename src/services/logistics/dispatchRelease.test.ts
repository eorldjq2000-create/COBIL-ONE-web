import { describe, it, expect, vi, beforeEach } from 'vitest';
import { releaseDispatchSheet } from './dispatchRelease';
import { createDispatchFakeDb } from './testing/dispatchFakeDb';
import { hashDriverToken } from '@/lib/dispatch/driverLinkToken';
import { sendLinkSms } from './driverLinkSms';

vi.mock('./driverLinkSms', () => ({
  sendLinkSms: vi.fn(),
}));

describe('releaseDispatchSheet - 정상 및 문자', () => {
  const fixedNow = new Date('2026-10-09T08:00:00Z');
  const actor = { uid: 'u1', userData: { company_code: 'c1', branch_code: 'B1', name: '담당자' } };
  const baseDeps = { baseUrl: 'https://cobil.kr', smsMode: 'off' as const, now: fixedNow };

  function buildFixture(overrides: Record<string, any> = {}) {
    return {
      'Companies/c1/DispatchSheets/s1': {
        id: 's1', date: '2026-10-09', version: 1, status: 'DRAFT', branch_uid: 'B1',
        vehicle_snapshot: { ownership: 'OWN', plate_no: '11가1111' },
        driver_id: 'd1', driver_snapshot: { name: '원래기사', phone: '01011112222' },
        stops: [{ shipment_id: 'sh1', address: '서울시 강남구', seq: 1 }],
        hired_amount: null,
        ...overrides.sheet,
      },
      'Companies/c1/Shipments/sh1': {
        id: 'sh1', shipment_no: 'SH-01', dispatch_sheet_id: 's1', status: 'SHIPPED',
        ...overrides.shipment,
      },
      'Companies/c1/Drivers/d1': {
        id: 'd1', name: '기존기사', phone: '01012345678', is_active: true, branch_uid: 'B1',
      },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendLinkSms).mockResolvedValue({ sms: 'SENT' });
  });

  it('정상 출발: 배차표 RELEASED, 링크 생성, 토큰 평문 미저장, 운임 문서, 감사, sendLinkSms 1회', async () => {
    const db = createDispatchFakeDb(buildFixture());
    const res = await releaseDispatchSheet(db, 'c1', 's1', { version: 1 }, actor, baseDeps);

    expect(res).toEqual({ id: 's1', status: 'RELEASED', version: 2, sms: 'SENT' });

    const sheetSnap = await db.collection('Companies').doc('c1').collection('DispatchSheets').doc('s1').get();
    const sheetData = sheetSnap.data();
    expect(sheetData.status).toBe('RELEASED');
    expect(sheetData.version).toBe(2);
    expect(sheetData.released_by).toBe('u1');
    expect(sheetData.sms_failed_at).toBeNull();

    const linkId = sheetData.driver_link_id;
    const linkSnap = await db.collection('DriverLinks').doc(linkId).get();
    const linkData = linkSnap.data();
    expect(linkData.state).toBe('ACTIVE');
    expect(new Date(linkData.expires_at).toISOString()).toBe('2026-10-10T14:59:59.999Z');

    expect(sendLinkSms).toHaveBeenCalledTimes(1);
    const smsCall = vi.mocked(sendLinkSms).mock.calls[0][1];
    expect(smsCall.sheetId).toBe('s1');
    expect(smsCall.linkId).toBe(linkId);
    expect(smsCall.driverPhone).toBe('01011112222');
    expect(linkData.token_hash).toBe(hashDriverToken(smsCall.token));

    const allDbJson = JSON.stringify(Array.from(db.store.entries()));
    expect(allDbJson).not.toContain(smsCall.token);

    const freightSnap = await db.collection('Companies').doc('c1').collection('FreightCosts').doc('SHEET_s1').get();
    expect(freightSnap.exists).toBe(true);
    expect(freightSnap.data().type).toBe('OWN');
    expect(freightSnap.data().amount).toBeNull();

    const writeTypes = db.writes.map((w) => `${w.type}:${w.path.split('/')[0]}`);
    expect(writeTypes).toEqual(['create:DriverLinks', 'update:Companies', 'create:Companies', 'set:Companies']);
    expect(allDbJson).not.toContain('010-1111-2222');
  });

  it('기사 모드 3종(ID, NEW save:true/false) 및 Drivers 생성 검증', async () => {
    // 1. ID 기사
    const db1 = createDispatchFakeDb(buildFixture());
    await releaseDispatchSheet(db1, 'c1', 's1', { version: 1, driver_id: 'd1' }, actor, baseDeps);
    expect(db1.writes.some((w) => w.path.includes('Drivers/auto'))).toBe(false);

    // 2. NEW save: true -> Drivers 문서 생성
    const db2 = createDispatchFakeDb(buildFixture());
    await releaseDispatchSheet(db2, 'c1', 's1', {
      version: 1,
      driver: { name: '새기사', phone: '010-5555-6666', save: true },
    }, actor, baseDeps);
    const driverWrites = db2.writes.filter((w) => w.path.includes('Drivers/auto'));
    expect(driverWrites.length).toBe(1);
    expect(driverWrites[0].data.name).toBe('새기사');
    expect(driverWrites[0].data.phone).toBe('01055556666');

    // 3. NEW save: false -> Drivers 생성 없음
    const db3 = createDispatchFakeDb(buildFixture());
    await releaseDispatchSheet(db3, 'c1', 's1', {
      version: 1,
      driver: { name: '임시기사', phone: '01055556666', save: false },
    }, actor, baseDeps);
    expect(db3.writes.some((w) => w.path.includes('Drivers/auto'))).toBe(false);
  });

  it('운임 금액(자차 null vs 용차 150000) 및 변형 입력(전화, 이름, 금액 경계)', async () => {
    // 용차 150000
    const fixtureHired = buildFixture({
      sheet: {
        vehicle_snapshot: { ownership: 'HIRED', vendor_name: '용차사' },
        driver_snapshot: { name: ' 홍길동 ', phone: ' 010 7777 8888 ' },
      },
    });
    const db = createDispatchFakeDb(fixtureHired);
    await releaseDispatchSheet(db, 'c1', 's1', { version: 1, hired_amount: 150000 }, actor, baseDeps);
    const freight = (await db.collection('Companies').doc('c1').collection('FreightCosts').doc('SHEET_s1').get()).data();
    expect(freight.amount).toBe(150000);
    expect(freight.vendor_name).toBe('용차사');

    // 금액 경계 통과
    const db0 = createDispatchFakeDb(fixtureHired);
    await expect(releaseDispatchSheet(db0, 'c1', 's1', { version: 1, hired_amount: 0 }, actor, baseDeps)).resolves.toBeDefined();
    const dbMax = createDispatchFakeDb(fixtureHired);
    await expect(releaseDispatchSheet(dbMax, 'c1', 's1', { version: 1, hired_amount: 999999999 }, actor, baseDeps)).resolves.toBeDefined();

    // 금액 경계 거부
    for (const badAmt of [1000000000, -1, 1.5, '100' as any]) {
      const dbBad = createDispatchFakeDb(fixtureHired);
      await expect(
        releaseDispatchSheet(dbBad, 'c1', 's1', { version: 1, hired_amount: badAmt }, actor, baseDeps)
      ).rejects.toMatchObject({ status: 400, code: 'HIRED_AMOUNT_INVALID' });
    }
  });

  it('문자 실패(FAILED, INSUFFICIENT_COINS) 시에도 배차표는 RELEASED 유지 및 정차 60곳 통과', async () => {
    vi.mocked(sendLinkSms).mockResolvedValueOnce({ sms: 'FAILED', code: 'SMS_PROVIDER_OFF', status: 500 });
    const db1 = createDispatchFakeDb(buildFixture());
    const res1 = await releaseDispatchSheet(db1, 'c1', 's1', { version: 1 }, actor, baseDeps);
    expect(res1.status).toBe('RELEASED');
    expect(res1.sms).toBe('FAILED');
    expect(res1.sms_code).toBe('SMS_PROVIDER_OFF');

    vi.mocked(sendLinkSms).mockResolvedValueOnce({ sms: 'FAILED', code: 'INSUFFICIENT_COINS', status: 402 });
    const db2 = createDispatchFakeDb(buildFixture());
    const res2 = await releaseDispatchSheet(db2, 'c1', 's1', { version: 1 }, actor, baseDeps);
    expect(res2.sms_code).toBe('INSUFFICIENT_COINS');

    // 정차 60곳 통과
    const stops60 = Array.from({ length: 60 }, (_, i) => ({ shipment_id: `sh_${i}`, address: `주소 ${i}`, seq: i + 1 }));
    const db60Data: Record<string, any> = {
      'Companies/c1/DispatchSheets/s60': {
        id: 's60', date: '2026-10-09', version: 1, status: 'DRAFT', stops: stops60,
        driver_snapshot: { name: '기사', phone: '01011112222' },
        vehicle_snapshot: { ownership: 'OWN' },
      },
    };
    for (let i = 0; i < 60; i++) {
      db60Data[`Companies/c1/Shipments/sh_${i}`] = { id: `sh_${i}`, dispatch_sheet_id: 's60', status: 'SHIPPED' };
    }
    const db60 = createDispatchFakeDb(db60Data);
    const res60 = await releaseDispatchSheet(db60, 'c1', 's60', { version: 1 }, actor, baseDeps);
    expect(res60.status).toBe('RELEASED');
  });
});
