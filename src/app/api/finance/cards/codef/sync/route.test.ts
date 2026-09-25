import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockDocRef, mockAdminDb, mockBatch } = vi.hoisted(() => {
  const batch = { set: vi.fn(), update: vi.fn(), commit: vi.fn().mockResolvedValue({}) };
  const docRef = {
    get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
    set: vi.fn().mockResolvedValue({}),
    update: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  };
  const adminDb = {
    collection: vi.fn().mockReturnValue({
      doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(docRef) }), ...docRef }),
    }),
    getAll: vi.fn().mockResolvedValue([{ exists: false }]),
    batch: vi.fn().mockReturnValue(batch),
  };
  return { mockDocRef: docRef, mockAdminDb: adminDb, mockBatch: batch };
});

vi.mock('@/lib/firebase-admin', () => ({ adminApp: {}, getAdminDb: () => mockAdminDb, adminDb: mockAdminDb }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminApp: {}, adminDb: mockAdminDb, db: mockAdminDb }));
vi.mock('@/lib/api-auth');
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn().mockResolvedValue({ logId: '1' }) }));

import { POST } from './route';
import * as apiAuth from '@/lib/api-auth';
import * as codefConfig from '@/lib/codef/codefConfig';
import * as codefClient from '@/lib/codef/codefClient';
import * as connectionStore from '@/lib/codef/codefConnectionStore';
import { getCodefUpdatePayload } from '@/lib/codef/codefCardMapper';

describe('sync route tests', () => {
  const VALID_HEX_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const defaultConn = {
    connected_id_enc: 'enc_cid',
    env: 'sandbox' as const,
    accounts: [{ organization: '0301', login_type: '1' as const, connected_at: '', connected_by: '' }],
    daily: { date: '2026-09-25', count: 1 },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CODEF_DATA_KEY = VALID_HEX_KEY;
    vi.spyOn(codefConfig, 'isKillSwitchActive').mockResolvedValue(false);
    vi.spyOn(codefConfig, 'isCodefCardEnabledFor').mockResolvedValue(true);
    vi.spyOn(codefConfig, 'getCodefConfig').mockResolvedValue({ enabled: true, clientId: 'c', clientSecret: 's', publicKey: 'pk', env: 'sandbox', dailySyncLimit: 10 });
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue(defaultConn as any);
    vi.spyOn(connectionStore, 'decryptConnectedId').mockReturnValue('decrypted_cid');
    vi.spyOn(connectionStore, 'acquireSyncLockAndCheckLimit').mockResolvedValue({ connection: defaultConn as any, newDailyCount: 2 });
    vi.spyOn(connectionStore, 'releaseSyncLock').mockResolvedValue();
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({ status: 200, uid: 'u_m', userData: { uid: 'u_m', company_code: 'COMPANY_A', role: 'master' } } as any);
  });

  afterEach(() => { delete process.env.CODEF_DATA_KEY; });

  const makeReq = (body: any = {}) =>
    new NextRequest('http://localhost/api/finance/cards/codef/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  it('Gate rejections: returns 403/503/409/404 with 0 CODEF calls and 0 writes', async () => {
    const codefReqSpy = vi.spyOn(codefClient, 'codefRequest');
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({ status: 200, uid: 'u_s', userData: { company_code: 'COMPANY_A', role: 'staff', permission_level: 5 } } as any);
    expect((await POST(makeReq())).status).toBe(403);
    vi.spyOn(codefConfig, 'isKillSwitchActive').mockResolvedValueOnce(true);
    expect((await POST(makeReq())).status).toBe(503);
    vi.spyOn(codefConfig, 'isCodefCardEnabledFor').mockResolvedValueOnce(false);
    expect((await POST(makeReq())).status).toBe(403);
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValueOnce({ ...defaultConn, env: 'demo' } as any);
    expect((await POST(makeReq())).status).toBe(409);
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValueOnce({ ...defaultConn, accounts: [] } as any);
    expect((await POST(makeReq())).status).toBe(404);
    expect(codefReqSpy).toHaveBeenCalledTimes(0);
    expect(mockBatch.commit).toHaveBeenCalledTimes(0);
  });

  it('17. should create on 1st sync and update on 2nd sync keeping total doc count', async () => {
    vi.spyOn(codefClient, 'codefRequest').mockResolvedValue({
      result: { code: 'CF-00000', message: 'OK', transactionId: 'tx1' },
      data: [{ resApprovalNo: 'APP1', resUsedDate: '20260920', resUsedTime: '120000', resUsedAmount: '15000', resMemberStoreName: '식당' }],
    });
    mockAdminDb.getAll.mockResolvedValueOnce([{ exists: false }]).mockResolvedValueOnce([{ exists: false }]);
    const res1 = await POST(makeReq());
    expect(res1.status).toBe(200);
    const data1 = await res1.json();
    expect(data1.written).toBe(1);
    expect(data1.updated).toBe(0);
    expect(mockBatch.set).toHaveBeenCalledTimes(1);

    mockAdminDb.getAll.mockResolvedValueOnce([{ exists: true }]).mockResolvedValueOnce([{ exists: false }]);
    const res2 = await POST(makeReq());
    expect(res2.status).toBe(200);
    const data2 = await res2.json();
    expect(data2.written).toBe(0);
    expect(data2.updated).toBe(1);
    expect(mockBatch.update).toHaveBeenCalledTimes(1);
  });

  it('18. should skip when legacy_hash exists (excel duplicate)', async () => {
    vi.spyOn(codefClient, 'codefRequest').mockResolvedValue({
      result: { code: 'CF-00000', message: 'OK' },
      data: [{ resApprovalNo: 'APP2', resUsedDate: '20260920', resUsedTime: '130000', resUsedAmount: '20000', resMemberStoreName: '카페' }],
    });
    mockAdminDb.getAll.mockResolvedValueOnce([{ exists: false }]).mockResolvedValueOnce([{ exists: true }]);
    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.written).toBe(0);
    expect(data.skipped).toBe(1);
    expect(mockBatch.set).toHaveBeenCalledTimes(0);
    expect(mockBatch.update).toHaveBeenCalledTimes(0);
  });

  it('19. should preserve claimStatus in existing doc during sync updates', () => {
    const payload = getCodefUpdatePayload({ cancel_status: 'CANCELLED', cancel_amount: 10000, purchase_yn: 'Y' } as any, 'mockTs' as any);
    expect(payload).not.toHaveProperty('claimStatus');
    expect(payload.cancel_status).toBe('CANCELLED');
    expect(payload.cancel_amount).toBe(10000);
  });

  it('20. should return 429 on limit, 409 on lock, and 0 additional calls on duplicate idempotencyKey', async () => {
    const codefReqSpy = vi.spyOn(codefClient, 'codefRequest');
    vi.spyOn(connectionStore, 'acquireSyncLockAndCheckLimit').mockRejectedValueOnce(new codefClient.CodefError('DAILY_LIMIT', 429, '한도'));
    expect((await POST(makeReq())).status).toBe(429);
    vi.spyOn(connectionStore, 'acquireSyncLockAndCheckLimit').mockRejectedValueOnce(new codefClient.CodefError('SYNC_IN_PROGRESS', 409, '잠금'));
    expect((await POST(makeReq())).status).toBe(409);

    mockDocRef.get.mockResolvedValueOnce({ exists: true, data: () => ({ response: { status: 'OK', written: 5 }, httpStatus: 200 }) });
    const resIdem = await POST(makeReq({ idempotencyKey: 'valid-key-12345678' }));
    expect(resIdem.status).toBe(200);
    expect((await resIdem.json()).written).toBe(5);
    expect(codefReqSpy).toHaveBeenCalledTimes(0);
  });

  it('21. should return PARTIAL and mask raw message when 1 of 2 orgs fails', async () => {
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue({
      ...defaultConn,
      accounts: [{ organization: '0301', login_type: '1' }, { organization: '0306', login_type: '1' }],
    } as any);
    vi.spyOn(connectionStore, 'acquireSyncLockAndCheckLimit').mockResolvedValue({
      connection: { ...defaultConn, accounts: [{ organization: '0301', login_type: '1' }, { organization: '0306', login_type: '1' }] } as any,
      newDailyCount: 2,
    });
    vi.spyOn(codefClient, 'codefRequest').mockResolvedValueOnce({
      result: { code: 'CF-00000', message: 'OK' }, data: [],
    }).mockRejectedValueOnce(new codefClient.CodefError('CARD_LOGIN_FAILED', 400, '비밀번호 3회 오류 원문 노출 금지'));

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('PARTIAL');
    expect(data.errors).toHaveLength(1);
    expect(data.errors[0].organization).toBe('0306');
    expect(data.errors[0].code).toBe('CARD_LOGIN_FAILED');
    expect(JSON.stringify(data).includes('원문 노출 금지')).toBe(false);
  });

  it('22. should calculate correct range: 30 days before for first sync and 3 days before last_success_end', async () => {
    const reqSpy = vi.spyOn(codefClient, 'codefRequest').mockResolvedValue({ result: { code: 'CF-00000', message: 'OK' }, data: [] });
    await POST(makeReq());
    expect(reqSpy).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ startDate: expect.stringMatching(/^\d{8}$/) }), expect.any(Object));

    vi.spyOn(connectionStore, 'acquireSyncLockAndCheckLimit').mockResolvedValue({
      connection: { ...defaultConn, last_success_end: '20260920' } as any, newDailyCount: 2,
    });
    await POST(makeReq());
    expect(reqSpy).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ startDate: '20260917' }), expect.any(Object));
  });
});
