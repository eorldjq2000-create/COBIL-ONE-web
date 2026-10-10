import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reissueDriverLink } from './dispatchLinkReissue';
import { createDispatchFakeDb } from './testing/dispatchFakeDb';
import { sendLinkSms } from './driverLinkSms';
import { hashDriverToken } from '@/lib/dispatch/driverLinkToken';
import { linkAccessScope } from '@/lib/dispatch/driverLinkExpiry';

vi.mock('./driverLinkSms', () => ({
  sendLinkSms: vi.fn(),
}));

describe('reissueDriverLink (정상 케이스)', () => {
  const actor = { uid: 'user_1', userData: { company_code: 'COMP_A', branch_code: 'HQ', name: '관리자' } };
  const fixedNow = new Date('2026-10-10T02:00:00.000Z');
  const nowMs = fixedNow.getTime();

  function makeSeed(opts: { linkState?: string; count?: number; day?: string; rework?: boolean } = {}): Record<string, any> {
    return {
      'Companies/COMP_A': { company_name: '테스트회사' },
      'Companies/COMP_A/DispatchSheets/sheet_1': {
        id: 'sheet_1', company_code: 'COMP_A', status: 'RELEASED', date: '2026-10-10', version: 2,
        driver_link_id: 'link_old', link_reissue_day: opts.day ?? null, link_reissue_count: opts.count ?? 0,
        driver_id: 'drv_1', driver_snapshot: { name: '홍길동', phone: '010-1111-2222' },
        stops: [{ seq: 1, shipment_id: 'sh_1', status: 'PENDING', address: '서울' }],
      },
      'DriverLinks/link_old': {
        id: 'link_old', company_code: 'COMP_A', sheet_id: 'sheet_1', driver_name: '홍길동',
        driver_phone: '010-1111-2222', token_hash: 'hash_old', state: opts.linkState || 'ACTIVE',
        pre_epoch: 0, expires_at: nowMs + 86400000,
        undo_until: opts.linkState === 'UNDO_ONLY' ? nowMs + 60000 : null,
        rework_shipment_id: opts.rework ? 'sh_rework' : null,
        session_hash: 'sess_1', otp_hash: 'otp_1',
      },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendLinkSms).mockResolvedValue({ sms: 'SENT' });
  });

  it('① SMS: 옛 링크 회수·새 링크 ACTIVE·배차표 갱신·토큰 비저장·writes 4개', async () => {
    const db = createDispatchFakeDb(makeSeed());
    const res = await reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    });
    expect(res).toEqual({ id: 'sheet_1', mode: 'SMS', sms: 'SENT' });
    expect(sendLinkSms).toHaveBeenCalledTimes(1);

    const oldLink = db.store.get('DriverLinks/link_old');
    expect(oldLink.state).toBe('REVOKED');
    expect(oldLink.revoked_reason).toBe('REISSUE');
    expect(oldLink.pre_epoch).toBe(1);
    expect(oldLink.session_hash).toBeNull();
    expect(oldLink.otp_hash).toBeNull();
    expect(linkAccessScope(oldLink, nowMs)).toBe('NONE');

    const sheet = db.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    const newLinkId = sheet.driver_link_id;
    expect(newLinkId).not.toBe('link_old');
    expect(sheet.version).toBe(2);
    expect(sheet.link_reissue_count).toBe(1);
    expect(sheet.sms_failed_at).toBeNull();

    const newLink = db.store.get(`DriverLinks/${newLinkId}`);
    expect(newLink.state).toBe('ACTIVE');
    expect(linkAccessScope(newLink, nowMs)).toBe('FULL');
    const sentToken = vi.mocked(sendLinkSms).mock.calls[0][1].token;
    expect(newLink.token_hash).toBe(hashDriverToken(sentToken));

    expect(JSON.stringify(Array.from(db.store.values()))).not.toContain(sentToken);
    expect(db.writes.map(w => w.type)).toEqual(['update', 'create', 'update', 'set']);
  });

  it('② 옛 링크가 UNDO_ONLY, REWORK_ONLY, LOCKED, ACTIVE 각각일 때 모두 REVOKED', async () => {
    for (const st of ['UNDO_ONLY', 'REWORK_ONLY', 'LOCKED', 'ACTIVE']) {
      const db = createDispatchFakeDb(makeSeed({ linkState: st, rework: st === 'REWORK_ONLY' }));
      await reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
        mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
      });
      expect(db.store.get('DriverLinks/link_old').state).toBe('REVOKED');
    }
  });

  it('③ COPY: 문자 호출 0, link_url 형식 및 토큰 해시 일치', async () => {
    const db = createDispatchFakeDb(makeSeed());
    const res = await reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'COPY', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    });
    expect(sendLinkSms).not.toHaveBeenCalled();
    expect(res.mode).toBe('COPY');
    if (res.mode === 'COPY') {
      const match = res.link_url.match(/#t=([^#]+)$/);
      expect(match).not.toBeNull();
      const token = match![1];
      const sheet = db.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
      const newLink = db.store.get(`DriverLinks/${sheet.driver_link_id}`);
      expect(newLink.token_hash).toBe(hashDriverToken(token));
      expect(res.link_url).toBe(`https://cobil.kr/driver/enter#t=${token}`);
    }
  });

  it('④ 기사 변경: driver_id 갱신, driver save 시 Drivers 추가, 입력 없으면 유지', async () => {
    const seed = makeSeed();
    seed['Companies/COMP_A/Drivers/drv_2'] = { id: 'drv_2', name: '이순신', phone: '010-9999-8888', is_active: true };
    const db1 = createDispatchFakeDb(seed);
    await reissueDriverLink(db1, 'COMP_A', 'sheet_1', { driver_id: 'drv_2' }, actor, {
      mode: 'COPY', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    });
    const s1 = db1.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    expect(s1.driver_id).toBe('drv_2');
    expect(s1.driver_snapshot.name).toBe('이순신');

    const db2 = createDispatchFakeDb(makeSeed());
    await reissueDriverLink(db2, 'COMP_A', 'sheet_1', { driver: { name: '강감찬', phone: '010-3333-4444', save: true } }, actor, {
      mode: 'COPY', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    });
    const s2 = db2.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    expect(s2.driver_snapshot.name).toBe('강감찬');
    expect(Array.from(db2.store.keys()).some(k => k.startsWith('Companies/COMP_A/Drivers/auto_'))).toBe(true);

    const db3 = createDispatchFakeDb(makeSeed());
    await reissueDriverLink(db3, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'COPY', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    });
    const s3 = db3.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    expect(s3.driver_snapshot.name).toBe('홍길동');
  });

  it('⑤ 상한: 10회 후 11번째 429 차단(쓰기 0), 어제 count 10은 오늘 1회 리셋, KST 자정 경계', async () => {
    const db1 = createDispatchFakeDb(makeSeed({ day: '2026-10-10', count: 10 }));
    await expect(reissueDriverLink(db1, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 429, code: 'REISSUE_LIMIT' });
    expect(db1.writes.length).toBe(0);
    expect(sendLinkSms).not.toHaveBeenCalled();

    const db2 = createDispatchFakeDb(makeSeed({ day: '2026-10-09', count: 10 }));
    await reissueDriverLink(db2, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    });
    expect(db2.store.get('Companies/COMP_A/DispatchSheets/sheet_1').link_reissue_count).toBe(1);

    const db3 = createDispatchFakeDb(makeSeed({ day: '2026-10-09', count: 10 }));
    const tBeforeMidnight = new Date('2026-10-09T14:59:59.999Z');
    await expect(reissueDriverLink(db3, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: tBeforeMidnight,
    })).rejects.toMatchObject({ status: 429, code: 'REISSUE_LIMIT' });

    const tMidnight = new Date('2026-10-09T15:00:00.000Z');
    await reissueDriverLink(db3, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: tMidnight,
    });
    expect(db3.store.get('Companies/COMP_A/DispatchSheets/sheet_1').link_reissue_count).toBe(1);
  });

  it('⑥ 문자 실패 코드 전달(INSUFFICIENT_COINS 등) 시 배차표·링크는 생성 상태 그대로 반환', async () => {
    vi.mocked(sendLinkSms).mockResolvedValueOnce({ sms: 'FAILED', code: 'INSUFFICIENT_COINS', status: 402 });
    const db = createDispatchFakeDb(makeSeed());
    const res = await reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    });
    expect(res).toEqual({ id: 'sheet_1', mode: 'SMS', sms: 'FAILED', sms_code: 'INSUFFICIENT_COINS' });
    const sheet = db.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    expect(sheet.driver_link_id).not.toBe('link_old');
  });
});
