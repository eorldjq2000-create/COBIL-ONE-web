import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { sendLinkSms } from './driverLinkSms';

vi.mock('@/lib/sms/sendDriverSms', () => ({
  sendDriverSms: vi.fn(),
}));

import { sendDriverSms } from '@/lib/sms/sendDriverSms';

describe('driverLinkSms', () => {
  const secretToken = 'sec_token_secret_123';
  const baseInput = {
    cc: 'cobil',
    sheetId: 'sheet_01',
    linkId: 'link_99',
    token: secretToken,
    driverPhone: '01012345678',
    date: '2026-10-10',
    stopCount: 3,
    uid: 'u_sender',
    baseUrl: 'https://example.test',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('성공: 회사명 반영, sendDriverSms 인자 및 본문 정확 일치', async () => {
    const db = createFakeDb({
      'Companies/cobil': { company_name: '코빌물류' },
      'Companies/cobil/DispatchSheets/sheet_01': { driver_link_id: 'link_99' },
    });

    vi.mocked(sendDriverSms).mockResolvedValue({ ok: true, usage: 'COUNT_ONLY' } as any);

    const res = await sendLinkSms(db, baseInput, { mode: 'mock' });
    expect(res).toEqual({ sms: 'SENT' });

    expect(sendDriverSms).toHaveBeenCalledWith(
      db,
      {
        cc: 'cobil',
        uid: 'u_sender',
        to: '01012345678',
        body: `[코빌물류] 2026-10-10 배송 3곳 배차표: https://example.test/driver/enter#t=${secretToken}`,
        idempotencyKey: 'link_link_99',
        now: expect.any(Date),
      },
      { mode: 'mock' }
    );
  });

  it('company_name 없음/공백만 -> 회사코드(cc) 폴백', async () => {
    const db = createFakeDb({
      'Companies/cobil': { company_name: '   ' },
    });

    vi.mocked(sendDriverSms).mockResolvedValue({ ok: true, usage: 'INCLUDED' } as any);
    await sendLinkSms(db, baseInput, { mode: 'mock' });

    const calledBody = vi.mocked(sendDriverSms).mock.calls[0][1].body;
    expect(calledBody).toContain('[cobil]');
  });

  it('실패: driver_link_id 일치시 sms_failed_at 기록', async () => {
    const db = createFakeDb({
      'Companies/cobil/DispatchSheets/sheet_01': { driver_link_id: 'link_99' },
    });

    vi.mocked(sendDriverSms).mockResolvedValue({
      ok: false,
      code: 'SMS_SEND_FAILED',
      status: 502,
    });

    const res = await sendLinkSms(db, baseInput, { mode: 'mock' });
    expect(res).toEqual({ sms: 'FAILED', code: 'SMS_SEND_FAILED', status: 502 });

    const sheetSnap = await db.collection('Companies').doc('cobil').collection('DispatchSheets').doc('sheet_01').get();
    expect(sheetSnap.data().sms_failed_at).toBeInstanceOf(Date);
  });

  it('실패: driver_link_id 불일치시 쓰기 0, 문서 없어도 쓰기 0 및 예외 없음', async () => {
    const db = createFakeDb({
      'Companies/cobil/DispatchSheets/sheet_01': { driver_link_id: 'other_link' },
    });

    vi.mocked(sendDriverSms).mockResolvedValue({
      ok: false,
      code: 'SMS_SEND_FAILED',
      status: 502,
    });

    // 불일치 케이스
    const res1 = await sendLinkSms(db, baseInput, { mode: 'mock' });
    expect(res1).toEqual({ sms: 'FAILED', code: 'SMS_SEND_FAILED', status: 502 });
    const sheetSnap = await db.collection('Companies').doc('cobil').collection('DispatchSheets').doc('sheet_01').get();
    expect(sheetSnap.data().sms_failed_at).toBeUndefined();

    // 배차표 문서 없음 케이스
    const dbEmpty = createFakeDb();
    const res2 = await sendLinkSms(dbEmpty, baseInput, { mode: 'mock' });
    expect(res2).toEqual({ sms: 'FAILED', code: 'SMS_SEND_FAILED', status: 502 });
  });

  it('INSUFFICIENT_COINS 코드 및 402 상태 그대로 전달', async () => {
    const db = createFakeDb();
    vi.mocked(sendDriverSms).mockResolvedValue({
      ok: false,
      code: 'INSUFFICIENT_COINS',
      status: 402,
    });

    const res = await sendLinkSms(db, baseInput, { mode: 'mock' });
    expect(res).toEqual({ sms: 'FAILED', code: 'INSUFFICIENT_COINS', status: 402 });
  });

  it('console 로그 스파이에 평문 토큰 문자열이 한 번도 노출되지 않음', async () => {
    const db = createFakeDb();
    vi.mocked(sendDriverSms).mockResolvedValue({
      ok: false,
      code: 'SMS_SEND_FAILED',
      status: 502,
    });

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await sendLinkSms(db, baseInput, { mode: 'mock' });

    const allSpies = [logSpy, infoSpy, warnSpy, errSpy];
    for (const spy of allSpies) {
      for (const call of spy.mock.calls) {
        const flat = call.map((c) => String(c)).join(' ');
        expect(flat).not.toContain(secretToken);
      }
      spy.mockRestore();
    }
  });
});
