import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reissueDriverLink } from './dispatchLinkReissue';
import { closeDispatchSheet } from './dispatchEnd';
import { createDispatchFakeDb } from './testing/dispatchFakeDb';
import { sendLinkSms } from './driverLinkSms';

vi.mock('./driverLinkSms', () => ({
  sendLinkSms: vi.fn(),
}));

describe('reissueDriverLink (거부 및 경합)', () => {
  const actor = { uid: 'u_1', userData: { company_code: 'COMP_A', branch_code: 'HQ', name: '관리자' } };
  const fixedNow = new Date('2026-10-10T02:00:00.000Z');

  function makeSeed(status = 'RELEASED', linkId: string | null = 'link_old'): Record<string, any> {
    return {
      'Companies/COMP_A': { company_name: '회사A' },
      'Companies/COMP_A/DispatchSheets/sheet_1': {
        id: 'sheet_1', company_code: 'COMP_A', status, date: '2026-10-10', version: 1,
        driver_link_id: linkId, link_reissue_day: null, link_reissue_count: 0,
        driver_id: 'drv_1', driver_snapshot: { name: '홍길동', phone: '010-1111-2222' },
        stops: [{ seq: 1, shipment_id: 'sh_1', status: 'PENDING', address: '서울' }],
      },
      'DriverLinks/link_old': {
        id: 'link_old', company_code: 'COMP_A', sheet_id: 'sheet_1', driver_name: '홍길동',
        driver_phone: '010-1111-2222', token_hash: 'hash_old', state: 'ACTIVE',
        pre_epoch: 0, expires_at: fixedNow.getTime() + 86400000,
      },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendLinkSms).mockResolvedValue({ sms: 'SENT' });
  });

  it('상태 DRAFT, DONE, CANCELED 거부 시 INVALID_STATUS, 쓰기 0, 문자 0', async () => {
    for (const st of ['DRAFT', 'DONE', 'CANCELED']) {
      const db = createDispatchFakeDb(makeSeed(st));
      await expect(reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
        mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
      })).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });
      expect(db.writes.length).toBe(0);
      expect(sendLinkSms).not.toHaveBeenCalled();
    }
  });

  it('driver_link_id 가 null 이면 NO_LINK, 쓰기 0, 문자 0', async () => {
    const db = createDispatchFakeDb(makeSeed('RELEASED', null));
    await expect(reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 409, code: 'NO_LINK' });
    expect(db.writes.length).toBe(0);
    expect(sendLinkSms).not.toHaveBeenCalled();
  });

  it('다른 회사, 없는 배차표, 지점 격리 시 404 SHEET_NOT_FOUND 본문', async () => {
    const db = createDispatchFakeDb(makeSeed());
    await expect(reissueDriverLink(db, 'COMP_B', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 404, code: 'SHEET_NOT_FOUND' });

    await expect(reissueDriverLink(db, 'COMP_A', 'non_existent', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 404, code: 'SHEET_NOT_FOUND' });

    const seedBranch = makeSeed();
    seedBranch['Companies/COMP_A'].branch_isolation = true;
    seedBranch['Companies/COMP_A/DispatchSheets/sheet_1'].branch_uid = 'branch_other';
    const branchActor = { uid: 'u_b', userData: { company_code: 'COMP_A', branch_code: 'BRANCH_1', branch_uid: 'branch_1', role: 'STAFF' } };
    const dbBranch = createDispatchFakeDb(seedBranch);
    await expect(reissueDriverLink(dbBranch, 'COMP_A', 'sheet_1', {}, branchActor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 404, code: 'SHEET_NOT_FOUND' });
  });

  it('UNKNOWN_FIELD(company_code 등) 및 DRIVER_* 유효성 오류', async () => {
    const db = createDispatchFakeDb(makeSeed());
    await expect(reissueDriverLink(db, 'COMP_A', 'sheet_1', { company_code: 'COMP_A' }, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 400, code: 'UNKNOWN_FIELD' });

    await expect(reissueDriverLink(db, 'COMP_A', 'sheet_1', { driver_id: 'd1', driver: { name: 'A' } }, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 400, code: 'DRIVER_INPUT_CONFLICT' });

    await expect(reissueDriverLink(db, 'COMP_A', 'sheet_1', { driver_id: 'drv_missing' }, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 404, code: 'DRIVER_NOT_FOUND' });
  });

  it('경합: 2개 재발급 동시 실행 시 ACTIVE 링크는 정확히 1개, 이전 링크 REVOKED, count 2', async () => {
    const db = createDispatchFakeDb(makeSeed());
    const [res1, res2] = await Promise.all([
      reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
        mode: 'COPY', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
      }),
      reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
        mode: 'COPY', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
      }),
    ]);
    expect(res1.mode).toBe('COPY');
    expect(res2.mode).toBe('COPY');

    const sheet = db.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    expect(sheet.link_reissue_count).toBe(2);

    const activeLinks = Array.from(db.store.entries())
      .filter(([k, v]) => k.startsWith('DriverLinks/') && v.state === 'ACTIVE');
    expect(activeLinks.length).toBe(1);
    expect(activeLinks[0][0]).toBe(`DriverLinks/${sheet.driver_link_id}`);
  });

  it('사이 커밋: 마감(closeDispatchSheet)이 먼저 끼면 재발급이 INVALID_STATUS', async () => {
    const db = createDispatchFakeDb(makeSeed());
    await closeDispatchSheet(db, 'COMP_A', 'sheet_1', {}, actor, { now: fixedNow });
    await expect(reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
      mode: 'SMS', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
    })).rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });
  });
});
