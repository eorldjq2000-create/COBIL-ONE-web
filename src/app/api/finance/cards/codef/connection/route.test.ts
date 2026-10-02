import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

const { mockDocRef, mockAdminDb } = vi.hoisted(() => {
  const docRef = { get: vi.fn().mockResolvedValue({ exists: false }), update: vi.fn().mockResolvedValue({}), delete: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue({}) };
  const adminDb = { collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: () => ({ doc: () => docRef }), ...docRef }) }) };
  return { mockDocRef: docRef, mockAdminDb: adminDb };
});
vi.mock('@/lib/firebase-admin', () => ({ adminApp: {}, getAdminDb: () => mockAdminDb, adminDb: mockAdminDb }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminApp: {}, adminDb: mockAdminDb, db: mockAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: vi.fn(() => 'FIELD_DELETE'), serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') }, Timestamp: { fromMillis: vi.fn((ms: number) => ({ toMillis: () => ms })) } }));
vi.mock('@/lib/api-auth');
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn().mockResolvedValue({ logId: '1' }) }));

import { GET, POST, DELETE } from './route';
import * as apiAuth from '@/lib/api-auth';
import * as codefConfig from '@/lib/codef/codefConfig';
import * as connectionStore from '@/lib/codef/codefConnectionStore';
import * as rateLimit from '@/lib/rateLimit';
import { CODEF_CONSENT_VERSION } from '@/lib/codef/codefConsent';

describe('connection route tests', () => {
  const originalFetch = global.fetch;
  const testPassword = 'Pw!test-9f3a';
  const VALID_HEX_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const VALID_CONSENTS = { collection: true, third_party: true, version: CODEF_CONSENT_VERSION };
  const testPublicKeyPem = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }).toString();

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CODEF_DATA_KEY = VALID_HEX_KEY;
    vi.spyOn(rateLimit, 'checkRateLimit').mockResolvedValue({ success: true, limit: 5, remaining: 4, reset: Date.now() + 3600000 });
    vi.spyOn(codefConfig, 'isKillSwitchActive').mockResolvedValue(false);
    vi.spyOn(codefConfig, 'isCodefCardEnabledFor').mockResolvedValue(true);
    vi.spyOn(codefConfig, 'getCodefConfig').mockResolvedValue({ enabled: true, clientId: 'c', clientSecret: 's', publicKey: testPublicKeyPem, env: 'sandbox', dailySyncLimit: 10 });
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({ status: 200, uid: 'u_m', userData: { uid: 'u_m', company_code: 'COMPANY_A', role: 'master' } } as any);
  });
  afterEach(() => { global.fetch = originalFetch; delete process.env.CODEF_DATA_KEY; });

  const makeReq = (body: any, method = 'POST', url = 'http://localhost/api/finance/cards/codef/connection') => new NextRequest(url, { method, headers: { 'Content-Type': 'application/json' }, body: method !== 'GET' ? JSON.stringify(body) : undefined });

  it('11. should return 403 with 0 fetch calls on low permission or company mismatch', async () => {
    const fetchSpy = vi.fn(); global.fetch = fetchSpy;
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({ status: 200, uid: 'u_s', userData: { company_code: 'COMPANY_A', role: 'staff', permission_level: 6 } } as any);
    expect((await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: VALID_CONSENTS }))).status).toBe(403);
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({ status: 200, uid: 'u_a', userData: { company_code: 'COMPANY_A', role: 'admin', permission_level: 9 } } as any);
    expect((await POST(makeReq({ company_code: 'COMPANY_B', organization: '0301', id: 'id', password: testPassword, consents: VALID_CONSENTS }))).status).toBe(403);
    expect(fetchSpy).toHaveBeenCalledTimes(0);
  });
  it('12. should return 503 when kill switch is on, and 403 when card_enabled is false with 0 fetch calls', async () => {
    const fetchSpy = vi.fn(); global.fetch = fetchSpy;
    vi.spyOn(codefConfig, 'isKillSwitchActive').mockResolvedValueOnce(true);
    expect((await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: VALID_CONSENTS }))).status).toBe(503);
    vi.spyOn(codefConfig, 'isCodefCardEnabledFor').mockResolvedValueOnce(false);
    expect((await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: VALID_CONSENTS }))).status).toBe(403);
    expect(fetchSpy).toHaveBeenCalledTimes(0);
  });
  it('13. should store encrypted doc JSON without plaintext connectedId or password using real saveConnectionAccount and encryptConnectedId', async () => {
    mockDocRef.set.mockClear(); mockDocRef.get.mockResolvedValue({ exists: false });
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue(null);
    const plainCid = 'test_connected_id_plain_xyz';
    global.fetch = vi.fn().mockImplementation(async (u: string) => u.includes('oauth/token') ? { ok: true, json: async () => ({ access_token: 'v_tok' }) } : { ok: true, text: async () => JSON.stringify({ result: { code: 'CF-00000', message: 'OK' }, data: { connectedId: plainCid } }) });
    const res = await POST(makeReq({ organization: '0301', id: 'myid', password: testPassword, consents: VALID_CONSENTS }));
    expect(res.status).toBe(200);
    expect(mockDocRef.set).toHaveBeenCalledTimes(1);
    const savedDocRoute = mockDocRef.set.mock.calls[0][0];
    expect(JSON.stringify(savedDocRoute).includes(plainCid)).toBe(false);
    expect(JSON.stringify(savedDocRoute).includes(testPassword)).toBe(false);
    expect(connectionStore.decryptConnectedId(savedDocRoute.connected_id_enc)).toBe(plainCid);
    let recordedSetPayload: any = null;
    const fakeDb = { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }), set: vi.fn().mockImplementation((p) => { recordedSetPayload = p; }) }) }) }) }) };
    await connectionStore.saveConnectionAccount('COMPANY_A', { organization: '0301', login_type: '1', connected_at: '2026-09-25T00:00:00Z', connected_by: 'u_test' }, plainCid, 'sandbox', fakeDb);
    expect(recordedSetPayload).not.toBeNull();
    expect(JSON.stringify(recordedSetPayload).includes(plainCid)).toBe(false);
    expect(JSON.stringify(recordedSetPayload).includes(testPassword)).toBe(false);
    expect(connectionStore.decryptConnectedId(recordedSetPayload.connected_id_enc)).toBe(plainCid);
  });
  it('14. should guarantee 0 leaks of test password in console logs across 3 execution paths', async () => {
    const logs: string[] = [];
    const push = (...args: any[]) => logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
    vi.spyOn(console, 'log').mockImplementation(push); vi.spyOn(console, 'error').mockImplementation(push); vi.spyOn(console, 'warn').mockImplementation(push);
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue(null); vi.spyOn(connectionStore, 'saveConnectionAccount').mockResolvedValue();
    const runPost = async (respFn: any) => {
      global.fetch = vi.fn().mockImplementation(async (u: string) => u.includes('oauth/token') ? { ok: true, json: async () => ({ access_token: 'tok' }) } : respFn());
      await POST(makeReq({ organization: '0301', id: 'id1', password: testPassword, consents: VALID_CONSENTS }));
    };
    await runPost(() => ({ ok: true, text: async () => JSON.stringify({ result: { code: 'CF-00000', message: 'OK' }, data: { connectedId: 'cid1' } }) }));
    await runPost(() => ({ ok: true, text: async () => JSON.stringify({ result: { code: 'CF-00000', message: 'OK' }, data: { errorList: [{ code: 'CF-12801', message: '실패' }] } }) }));
    global.fetch = vi.fn().mockRejectedValue(new Error('Network fail'));
    await POST(makeReq({ organization: '0301', id: 'id1', password: testPassword, consents: VALID_CONSENTS }));
    expect(logs.join(' ').includes(testPassword)).toBe(false);
  });
  it('15. should return 400 CARD_ACCOUNT_LOCKED on CF-12802 with 0 document writes', async () => {
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue(null);
    const saveSpy = vi.spyOn(connectionStore, 'saveConnectionAccount').mockResolvedValue();
    global.fetch = vi.fn().mockImplementation(async (u: string) => u.includes('oauth/token') ? { ok: true, json: async () => ({ access_token: 'tok' }) } : { ok: true, text: async () => JSON.stringify({ result: { code: 'CF-00000', message: 'OK' }, data: { errorList: [{ code: 'CF-12802', message: '잠김' }] } }) });
    const res = await POST(makeReq({ organization: '0301', id: 'id1', password: testPassword, consents: VALID_CONSENTS }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('CARD_ACCOUNT_LOCKED');
    expect(saveSpy).toHaveBeenCalledTimes(0);
  });
  it('16. should never return connectedId or sensitive keys in GET response', async () => {
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue({ connected_id_enc: 'enc_cid_777', env: 'sandbox', accounts: [{ organization: '0301', login_type: '1', connected_at: '2026-09-25T12:00:00Z', connected_by: 'u_m' }], daily: { date: '2026-09-25', count: 3 } });
    const res = await GET(makeReq(null, 'GET'));
    expect(res.status).toBe(200);
    const str = JSON.stringify(await res.json());
    expect(str.includes('enc_cid_777')).toBe(false);
    expect(str.includes('sec_sec')).toBe(false);
  });
  it('17. should return 503 with 0 CODEF calls on missing/weak DATA_KEY or decrypt failure', async () => {
    const fetchSpy = vi.fn(); global.fetch = fetchSpy;
    delete process.env.CODEF_DATA_KEY;
    expect((await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: VALID_CONSENTS }))).status).toBe(503);
    process.env.CODEF_DATA_KEY = 'weak-non-hex-key';
    expect((await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: VALID_CONSENTS }))).status).toBe(503);
    process.env.CODEF_DATA_KEY = VALID_HEX_KEY;
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue({ connected_id_enc: 'corrupted:payload:data', env: 'sandbox', accounts: [] });
    const saveSpy = vi.spyOn(connectionStore, 'saveConnectionAccount').mockResolvedValue();
    expect((await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: VALID_CONSENTS }))).status).toBe(503);
    expect(saveSpy).toHaveBeenCalledTimes(0);
    expect(fetchSpy).toHaveBeenCalledTimes(0);
  });
  it('18. should handle DELETE kill switch, CODEF fail pending, and preserve daily on last account removal', async () => {
    vi.spyOn(codefConfig, 'isKillSwitchActive').mockResolvedValue(true);
    expect((await DELETE(makeReq(null, 'DELETE', 'http://localhost/api/finance/cards/codef/connection?organization=0301'))).status).toBe(409);
    vi.spyOn(codefConfig, 'isKillSwitchActive').mockResolvedValue(false);
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue({ connected_id_enc: connectionStore.encryptConnectedId('cid_test'), env: 'sandbox', accounts: [{ organization: '0301', login_type: '1', connected_at: '', connected_by: '' }] });
    global.fetch = vi.fn().mockImplementation(async (u: string) => u.includes('oauth/token') ? { ok: true, json: async () => ({ access_token: 'tok' }) } : { status: 500, ok: false, text: async () => 'CODEF Error' });
    const failRes = await DELETE(makeReq(null, 'DELETE', 'http://localhost/api/finance/cards/codef/connection?organization=0301'));
    expect(failRes.status).toBe(502);
    expect(mockDocRef.update).toHaveBeenCalledWith({ codef_delete_pending: true });
    mockDocRef.get.mockResolvedValueOnce({ exists: true, data: () => ({ accounts: [{ organization: '0301', login_type: '1', connected_at: '', connected_by: '' }], daily: { date: '2026-09-25', count: 5 } }) });
    mockDocRef.update.mockClear(); mockDocRef.delete.mockClear();
    const { remainingAccounts } = await connectionStore.removeConnectionAccount('COMPANY_A', '0301', mockAdminDb);
    expect(remainingAccounts).toBe(0);
    expect(mockDocRef.delete).toHaveBeenCalledTimes(0);
    expect(mockDocRef.update).toHaveBeenCalledWith(expect.objectContaining({ accounts: [] }));
  }, 15000);
  it('19. should test acquireSyncLockAndCheckLimit under lock returns 409 with 0 writes', async () => {
    const mockTx = { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ sync_lock_until: { toMillis: () => Date.now() + 60000 }, daily: { date: '2026-09-25', count: 1 } }) }), update: vi.fn() };
    const mockDb = { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({}) }) }) }), runTransaction: async (cb: any) => cb(mockTx) };
    await expect(connectionStore.acquireSyncLockAndCheckLimit('COMPANY_A', 10, '2026-09-25', mockDb)).rejects.toMatchObject({ code: 'SYNC_IN_PROGRESS', status: 409 });
    expect(mockTx.update).toHaveBeenCalledTimes(0);
  });
  it('20. should test acquireSyncLockAndCheckLimit normal path and limit exceeded (429, 0 writes)', async () => {
    let updatePayload: any = null;
    const mockTxNormal = { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ daily: { date: '2026-09-25', count: 3 }, accounts: [{ organization: '0301' }] }) }), update: vi.fn().mockImplementation((_r, p) => { updatePayload = p; }) };
    const mockDbNormal = { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({}) }) }) }), runTransaction: async (cb: any) => cb(mockTxNormal) };
    const res = await connectionStore.acquireSyncLockAndCheckLimit('COMPANY_A', 10, '2026-09-25', mockDbNormal);
    expect(res.newDailyCount).toBe(4);
    expect(mockTxNormal.update).toHaveBeenCalledTimes(1);
    expect(updatePayload['daily.count']).toBe(4);
    expect(updatePayload['daily.date']).toBe('2026-09-25');
    let writeHappened = false;
    const mockTxLimit = { get: vi.fn().mockImplementation(async () => { if (writeHappened) throw new Error('write'); return { exists: true, data: () => ({ daily: { date: '2026-09-25', count: 10 } }) }; }), update: vi.fn().mockImplementation(() => { writeHappened = true; }) };
    const mockDbLimit = { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({}) }) }) }), runTransaction: async (cb: any) => cb(mockTxLimit) };
    await expect(connectionStore.acquireSyncLockAndCheckLimit('COMPANY_A', 10, '2026-09-25', mockDbLimit)).rejects.toMatchObject({ code: 'DAILY_LIMIT', status: 429 });
    expect(mockTxLimit.update).toHaveBeenCalledTimes(0);
  });
  it('21. should return 400 CONSENT_REQUIRED with 0 CODEF calls and 0 saves when consents are missing', async () => {
    const fetchSpy = vi.fn(); global.fetch = fetchSpy;
    const saveSpy = vi.spyOn(connectionStore, 'saveConnectionAccount').mockResolvedValue();
    const res = await POST(makeReq({ organization: '0301', id: 'id', password: testPassword }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('CONSENT_REQUIRED');
    expect(data.message).toBe('필수 동의가 필요합니다.');
    expect(fetchSpy).toHaveBeenCalledTimes(0);
    expect(saveSpy).toHaveBeenCalledTimes(0);
  });
  it('22. should return 400 with 0 CODEF calls when third_party is false or version is outdated', async () => {
    const fetchSpy = vi.fn(); global.fetch = fetchSpy;
    const saveSpy = vi.spyOn(connectionStore, 'saveConnectionAccount').mockResolvedValue();
    const resFalse = await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: { collection: true, third_party: false, version: CODEF_CONSENT_VERSION } }));
    expect(resFalse.status).toBe(400);
    expect((await resFalse.json()).error).toBe('CONSENT_REQUIRED');
    const resOld = await POST(makeReq({ organization: '0301', id: 'id', password: testPassword, consents: { collection: true, third_party: true, version: '2025-01-01' } }));
    expect(resOld.status).toBe(400);
    const dataOld = await resOld.json();
    expect(dataOld.error).toBe('CONSENT_REQUIRED');
    expect(dataOld.message).toBe('동의 내용이 바뀌었습니다. 다시 동의해 주세요.');
    expect(fetchSpy).toHaveBeenCalledTimes(0);
    expect(saveSpy).toHaveBeenCalledTimes(0);
  });
  it('23. should return 200 and store consent_version, consented_at, consented_by on valid consents', async () => {
    mockDocRef.set.mockClear(); mockDocRef.get.mockResolvedValue({ exists: false });
    vi.spyOn(connectionStore, 'getConnectionDoc').mockResolvedValue(null);
    let savedAccount: any = null;
    vi.spyOn(connectionStore, 'saveConnectionAccount').mockImplementation(async (_cc, account) => { savedAccount = account; });
    global.fetch = vi.fn().mockImplementation(async (u: string) => u.includes('oauth/token') ? { ok: true, json: async () => ({ access_token: 'v_tok' }) } : { ok: true, text: async () => JSON.stringify({ result: { code: 'CF-00000', message: 'OK' }, data: { connectedId: 'cid_valid' } }) });
    const res = await POST(makeReq({ organization: '0301', id: 'myid', password: testPassword, consents: VALID_CONSENTS }));
    expect(res.status).toBe(200);
    expect(savedAccount).not.toBeNull();
    expect(savedAccount.consent_version).toBe(CODEF_CONSENT_VERSION);
    expect(typeof savedAccount.consented_at).toBe('string');
    expect(savedAccount.consented_by).toBe('u_m');
  });
});
