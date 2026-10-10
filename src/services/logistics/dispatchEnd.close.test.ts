import { describe, it, expect, vi } from 'vitest';
import { closeDispatchSheet } from './dispatchEnd';
import { reissueDriverLink } from './dispatchLinkReissue';
import { createDispatchFakeDb } from './testing/dispatchFakeDb';
import { linkAccessScope } from '@/lib/dispatch/driverLinkExpiry';

vi.mock('./driverLinkSms', () => ({
  sendLinkSms: vi.fn().mockResolvedValue({ sms: 'SENT' }),
}));

describe('closeDispatchSheet', () => {
  const actor = { uid: 'u_admin', userData: { company_code: 'COMP_A', branch_code: 'HQ', name: '관리자' } };
  const fixedNow = new Date('2026-10-10T06:00:00.000Z');
  const nowMs = fixedNow.getTime();

  function makeSeed(opts: { sheetStatus?: string; linkState?: string; stops?: any[] } = {}) {
    const stops = opts.stops ?? [
      { seq: 1, shipment_id: 'sh_done', status: 'DONE', address: '서울 1' },
      { seq: 2, shipment_id: 'sh_p1', status: 'PENDING', address: '서울 2' },
      { seq: 3, shipment_id: 'sh_p2', status: 'PENDING', address: '서울 3' },
    ];
    return {
      'Companies/COMP_A': { company_name: '회사A' },
      'Companies/COMP_A/DispatchSheets/sheet_1': {
        id: 'sheet_1', company_code: 'COMP_A', status: opts.sheetStatus ?? 'RELEASED',
        date: '2026-10-10', version: 1, driver_link_id: 'link_1', stops,
      },
      'DriverLinks/link_1': {
        id: 'link_1', company_code: 'COMP_A', sheet_id: 'sheet_1', state: opts.linkState ?? 'ACTIVE',
        pre_epoch: 0, expires_at: nowMs + 86400000,
        undo_until: opts.linkState === 'UNDO_ONLY' ? nowMs + 60000 : null,
        rework_shipment_id: opts.linkState === 'REWORK_ONLY' ? 'sh_rework' : null,
      },
      'Companies/COMP_A/Shipments/sh_done': { id: 'sh_done', dispatch_sheet_id: 'sheet_1' },
      'Companies/COMP_A/Shipments/sh_p1': { id: 'sh_p1', dispatch_sheet_id: 'sheet_1' },
      'Companies/COMP_A/Shipments/sh_p2': { id: 'sh_p2', dispatch_sheet_id: 'sheet_1' },
    };
  }

  it('정상: DONE 정차 유지, PENDING 2개 SKIPPED(그 출하 null), 배차표 DONE(version+1, skipped 2), 링크 SHEET_CLOSED 회수', async () => {
    const db = createDispatchFakeDb(makeSeed());
    const res = await closeDispatchSheet(db, 'COMP_A', 'sheet_1', {}, actor, { now: fixedNow });
    expect(res).toEqual({ id: 'sheet_1', status: 'DONE', version: 2, skipped: 2 });

    const sheet = db.store.get('Companies/COMP_A/DispatchSheets/sheet_1');
    expect(sheet.status).toBe('DONE');
    expect(sheet.version).toBe(2);
    expect(sheet.stops[0].status).toBe('DONE');
    expect(sheet.stops[1].status).toBe('SKIPPED');
    expect(sheet.stops[2].status).toBe('SKIPPED');

    expect(db.store.get('Companies/COMP_A/Shipments/sh_done').dispatch_sheet_id).toBe('sheet_1');
    expect(db.store.get('Companies/COMP_A/Shipments/sh_p1').dispatch_sheet_id).toBeNull();
    expect(db.store.get('Companies/COMP_A/Shipments/sh_p2').dispatch_sheet_id).toBeNull();

    const link = db.store.get('DriverLinks/link_1');
    expect(link.state).toBe('REVOKED');
    expect(link.revoked_reason).toBe('SHEET_CLOSED');
    expect(linkAccessScope(link, nowMs)).toBe('NONE');
  });

  it('링크 상태가 UNDO_ONLY, REWORK_ONLY, LOCKED, ACTIVE 각각일 때 모두 REVOKED, scope NONE', async () => {
    for (const st of ['UNDO_ONLY', 'REWORK_ONLY', 'LOCKED', 'ACTIVE']) {
      const db = createDispatchFakeDb(makeSeed({ linkState: st }));
      await closeDispatchSheet(db, 'COMP_A', 'sheet_1', {}, actor, { now: fixedNow });
      const link = db.store.get('DriverLinks/link_1');
      expect(link.state).toBe('REVOKED');
      expect(linkAccessScope(link, nowMs)).toBe('NONE');
    }
  });

  it('대기(PENDING) 0개 RELEASED 배차표는 skipped 0 으로 성공', async () => {
    const stops = [{ seq: 1, shipment_id: 'sh_done', status: 'DONE', address: '서울' }];
    const db = createDispatchFakeDb(makeSeed({ stops }));
    const res = await closeDispatchSheet(db, 'COMP_A', 'sheet_1', {}, actor, { now: fixedNow });
    expect(res).toEqual({ id: 'sheet_1', status: 'DONE', version: 2, skipped: 0 });
    expect(db.store.get('Companies/COMP_A/DispatchSheets/sheet_1').status).toBe('DONE');
  });

  it('거부: DRAFT, DONE, CANCELED 는 INVALID_STATUS (쓰기 0)', async () => {
    for (const st of ['DRAFT', 'DONE', 'CANCELED']) {
      const db = createDispatchFakeDb(makeSeed({ sheetStatus: st }));
      await expect(closeDispatchSheet(db, 'COMP_A', 'sheet_1', {}, actor, { now: fixedNow }))
        .rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });
      expect(db.writes.length).toBe(0);
    }
  });

  it('거부: 입력에 키가 있으면 UNKNOWN_FIELD, 없는 배차표 404', async () => {
    const dbUnk = createDispatchFakeDb(makeSeed());
    await expect(closeDispatchSheet(dbUnk, 'COMP_A', 'sheet_1', { unexpected: true }, actor, { now: fixedNow }))
      .rejects.toMatchObject({ status: 400, code: 'UNKNOWN_FIELD' });

    const db404 = createDispatchFakeDb(makeSeed());
    await expect(closeDispatchSheet(db404, 'COMP_A', 'missing', {}, actor, { now: fixedNow }))
      .rejects.toMatchObject({ status: 404, code: 'SHEET_NOT_FOUND' });
  });

  it('경합: 마감과 재발급 동시 실행 시 최종 ACTIVE 링크는 0개', async () => {
    const db = createDispatchFakeDb(makeSeed());
    await Promise.allSettled([
      closeDispatchSheet(db, 'COMP_A', 'sheet_1', {}, actor, { now: fixedNow }),
      reissueDriverLink(db, 'COMP_A', 'sheet_1', {}, actor, {
        mode: 'COPY', baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow,
      }),
    ]);
    const activeLinks = Array.from(db.store.entries())
      .filter(([k, v]) => k.startsWith('DriverLinks/') && v.state === 'ACTIVE');
    expect(activeLinks.length).toBe(0);
  });
});
