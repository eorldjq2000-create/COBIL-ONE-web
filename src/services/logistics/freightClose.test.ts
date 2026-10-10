import { describe, it, expect, vi } from 'vitest';
import { createFreightFakeDb } from './testing/freightFakeDb';
import { closeFreightMonth, reopenFreightMonth } from './freightClose';
import { updateFreightCost } from './freightLedgerWrite';
import { releaseDispatchSheet } from './dispatchRelease';
import { cancelDispatchSheet } from './dispatchEnd';

vi.mock('./driverLinkSms', () => ({
  sendLinkSms: vi.fn().mockResolvedValue({ sms: 'SENT' }),
}));

describe('freightClose (DSP-I1b)', () => {
  const actor = { uid: 'u1', userData: { company_code: 'c1', name: '홍길동', role: 'admin' } };
  const fixedNow = new Date('2026-10-15T12:00:00.000Z');

  it('정상 마감: 필드·totals_snapshot·unconfirmed·감사로그1건·반환저장값', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/FreightCosts/c1': { type: 'HIRED', vendor_name: '용차1', amount: 50000, billed_amount: 52000, confirmed: true, settle_month: '2026-10' },
      'Companies/c1/FreightCosts/c2': { type: 'HIRED', vendor_name: '용차1', amount: 30000, billed_amount: 30000, confirmed: false, settle_month: '2026-10' },
    });
    const res = await closeFreightMonth(db, 'c1', '2026-10', actor, { now: fixedNow });
    expect(res).toEqual({
      closed: true, month: '2026-10', unconfirmed: 1, closed_at: fixedNow.getTime(),
      totals_snapshot: [{ type: 'HIRED', vendor: '용차1', count: 2, ledger_sum: 80000, billed_sum: 82000 }],
    });

    const closeDoc = db.store.get('Companies/c1/FreightMonthCloses/2026-10');
    expect(closeDoc).toMatchObject({
      month: '2026-10', closed_at: fixedNow, closed_by: 'u1', closed_by_name: '홍길동', unconfirmed: 1,
    });
    const audits = Array.from(db.store.entries()).filter(([k]) => k.startsWith('Companies/c1/AuditLogs/'));
    expect(audits).toHaveLength(1);
    expect(audits[0][1]).toMatchObject({ module: 'Freight', action: 'CREATE', document_id: '2026-10' });
  });

  it('거부 및 쓰기 0: 이미 마감(409), 미래 달(400), 5000건(422), 잘못된 month(400)', async () => {
    const db = createFreightFakeDb({ 'Companies/c1/FreightMonthCloses/2026-09': { closed: true } });
    await expect(closeFreightMonth(db, 'c1', '2026-09', actor, { now: fixedNow })).rejects.toMatchObject({ status: 409, code: 'ALREADY_CLOSED' });
    await expect(closeFreightMonth(db, 'c1', '2026-11', actor, { now: fixedNow })).rejects.toMatchObject({ status: 400, code: 'MONTH_IN_FUTURE' });
    for (const bad of [null, 202610, '2026-10 ', '2026-10/..', 'bad']) {
      await expect(closeFreightMonth(db, 'c1', bad, actor, { now: fixedNow })).rejects.toMatchObject({ status: 400, code: 'INVALID_MONTH' });
    }

    const bigStore: Record<string, any> = {};
    for (let i = 0; i < 5000; i++) {
      bigStore[`Companies/c1/FreightCosts/fc_${i}`] = { type: 'OWN', amount: 1000, settle_month: '2026-10' };
    }
    const dbBig = createFreightFakeDb(bigStore);
    await expect(closeFreightMonth(dbBig, 'c1', '2026-10', actor, { now: fixedNow })).rejects.toMatchObject({ status: 422, code: 'LEDGER_TOO_LARGE' });
    expect(db.writes.length).toBe(0);
    expect(dbBig.writes.length).toBe(0);
  });

  it('KST 월 경계 및 지난달·빈 운임 달 마감 허용', async () => {
    const db = createFreightFakeDb({});
    const resEmpty = await closeFreightMonth(db, 'c1', '2026-09', actor, { now: fixedNow });
    expect(resEmpty.totals_snapshot).toEqual([]);

    const tKst10 = new Date('2026-10-31T14:59:59.999Z'); // 23:59:59 KST
    await expect(closeFreightMonth(db, 'c1', '2026-11', actor, { now: tKst10 })).rejects.toMatchObject({ status: 400, code: 'MONTH_IN_FUTURE' });
    const tKst11 = new Date('2026-10-31T15:00:00.000Z'); // 00:00:00 KST 11월
    await expect(closeFreightMonth(db, 'c1', '2026-11', actor, { now: tKst11 })).resolves.toMatchObject({ closed: true });
  });

  it('마감 뒤 출발·취소 차단 및 회사 격리 검증', async () => {
    const makeRelease = (cc: string, id: string) => ({
      [`Companies/${cc}/DispatchSheets/${id}`]: {
        id, company_code: cc, date: '2026-10-10', version: 1, status: 'DRAFT', branch_uid: 'B1',
        vehicle_snapshot: { ownership: 'OWN', plate_no: '11가1111' }, driver_id: 'd1',
        driver_snapshot: { name: '기사', phone: '01011112222' },
        stops: [{ shipment_id: `sh_${id}`, address: '서울', seq: 1 }], hired_amount: null,
      },
      [`Companies/${cc}/Shipments/sh_${id}`]: {
        id: `sh_${id}`, shipment_no: `S-${id}`, dispatch_sheet_id: id, status: 'SHIPPED',
      },
      [`Companies/${cc}/Drivers/d1`]: { id: 'd1', name: '기사', phone: '01011112222', is_active: true },
    });
    const makeCancel = (cc: string, id: string) => ({
      [`Companies/${cc}`]: { company_name: cc },
      [`Companies/${cc}/DispatchSheets/${id}`]: {
        id, company_code: cc, status: 'RELEASED', date: '2026-10-10', version: 1,
        driver_link_id: `link_${id}`, stops: [{ shipment_id: `sh_${id}`, status: 'PENDING' }],
      },
      [`DriverLinks/link_${id}`]: { id: `link_${id}`, token: 't1', is_used: false },
    });

    const db = createFreightFakeDb({
      ...makeRelease('c1', 's_c1'),
      ...makeRelease('c2', 's_c2'),
      ...makeCancel('c1', 'c_c1'),
    });
    await closeFreightMonth(db, 'c1', '2026-10', actor, { now: fixedNow });

    await expect(releaseDispatchSheet(db, 'c1', 's_c1', { version: 1 }, actor, { baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow }))
      .rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });
    await expect(cancelDispatchSheet(db, 'c1', 'c_c1', { reason: '취소' }, actor, { now: fixedNow }))
      .rejects.toMatchObject({ status: 409, code: 'MONTH_CLOSED' });

    const actorC2 = { uid: 'u2', userData: { company_code: 'c2', name: '기사', role: 'admin' } };
    await expect(releaseDispatchSheet(db, 'c2', 's_c2', { version: 1 }, actorC2, { baseUrl: 'https://cobil.kr', smsMode: 'off', now: fixedNow }))
      .resolves.toMatchObject({ status: 'RELEASED' });
  });

  it('reopenFreightMonth: 유효성 검증 및 삭제·감사로그, 해제 후 PATCH 재개', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/FreightMonthCloses/2026-10': { month: '2026-10', closed_at: fixedNow, closed_by: 'u1' },
      'Companies/c1/FreightCosts/SHEET_s1': { type: 'HIRED', amount: 1000, settle_month: '2026-10', memo: '' },
    });

    await expect(reopenFreightMonth(db, 'c1', '2026-10', {}, actor)).rejects.toMatchObject({ status: 400, code: 'REASON_REQUIRED' });
    await expect(reopenFreightMonth(db, 'c1', '2026-10', { reason: '   ' }, actor)).rejects.toMatchObject({ status: 400, code: 'REASON_REQUIRED' });
    await expect(reopenFreightMonth(db, 'c1', '2026-10', { reason: 'a'.repeat(201) }, actor)).rejects.toMatchObject({ status: 400, code: 'REASON_REQUIRED' });
    await expect(reopenFreightMonth(db, 'c1', '2026-10', { reason: '사유', extra: 1 }, actor)).rejects.toMatchObject({ status: 400, code: 'UNKNOWN_FIELD' });
    await expect(reopenFreightMonth(db, 'c1', '2026-09', { reason: '사유' }, actor)).rejects.toMatchObject({ status: 404, code: 'NOT_CLOSED' });

    const reopened = await reopenFreightMonth(db, 'c1', '2026-10', { reason: '오류 정정' }, actor);
    expect(reopened).toEqual({ reopened: true, month: '2026-10' });
    expect(db.store.has('Companies/c1/FreightMonthCloses/2026-10')).toBe(false);

    const deleteAudit = Array.from(db.store.entries()).find(([k, v]: any) => k.startsWith('Companies/c1/AuditLogs/') && v.action === 'DELETE');
    expect(deleteAudit?.[1]).toMatchObject({ module: 'Freight', action: 'DELETE', document_id: '2026-10' });

    await expect(updateFreightCost(db, 'c1', 'SHEET_s1', { amount: 2000 }, actor, { now: fixedNow }))
      .resolves.toMatchObject({ ok: true, amount: 2000 });
  });

  it('경합: close 동시 호출 시 1건만 성공, 나머지는 ALREADY_CLOSED 409', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/FreightCosts/c1': { type: 'OWN', amount: 1000, settle_month: '2026-10' },
    });
    const results = await Promise.allSettled([
      closeFreightMonth(db, 'c1', '2026-10', actor, { now: fixedNow }),
      closeFreightMonth(db, 'c1', '2026-10', actor, { now: fixedNow }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as any).reason).toMatchObject({ status: 409, code: 'ALREADY_CLOSED' });
  });
});
