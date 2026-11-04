import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { GET as GET_STATUS } from './status/route';
import { POST as POST_VERIFY } from './verify/route';
import { POST as POST_ENROLL } from './enroll/route';
import { POST as POST_SETUP } from './setup/route';
import { POST as POST_BACKUP } from './backup-codes/route';
import { POST as POST_RESET } from './reset/route';
import { generateTotpSecret, encryptMfaSecret, decryptMfaSecret, generateTotpToken, hashBackupCode } from '@/lib/auth/adminMfa';
import { deriveMfaUiState } from '@/hooks/useAdminMfa';

const { mockVerifyAdmin, mockLogAuditEvent, mockSetCustomClaims, mockGetUser, store } = vi.hoisted(() => ({
  store: new Map<string, any>(),
  mockVerifyAdmin: vi.fn(),
  mockLogAuditEvent: vi.fn().mockResolvedValue(true),
  mockSetCustomClaims: vi.fn().mockResolvedValue(undefined),
  mockGetUser: vi.fn().mockResolvedValue({ customClaims: { existingClaim: 'ok' } }),
}));

vi.mock('@/lib/auth/verifyAdmin', async (orig) => ({ ...(await orig()), verifyAdmin: mockVerifyAdmin, logAuditEvent: mockLogAuditEvent }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser: mockGetUser, setCustomUserClaims: mockSetCustomClaims }) }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => new Date(), delete: () => '__DEL__' } }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn().mockResolvedValue({ success: true }) }));

const docOp = (p: string) => ({
  get: async () => ({ exists: store.has(p), data: () => store.get(p) }),
  set: async (d: any, o?: any) => store.set(p, { ...(o?.merge ? store.get(p) : {}), ...d }),
  update: async (d: any) => store.set(p, { ...(store.get(p) || {}), ...d }),
  delete: async () => store.delete(p),
  collection: (sub: string) => ({ doc: (sid: string) => docOp(`${p}/${sub}/${sid}`) }),
});

let txQueue = Promise.resolve();
vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(),
  adminDb: {
    collection: (col: string) => ({ doc: (id: string) => docOp(`${col}/${id}`) }),
    runTransaction: async (fn: any) => {
      let hasWritten = false;
      const res = txQueue.then(() => fn({
        get: async (r: any) => { if (hasWritten) throw new Error('Firestore: get after write'); return r.get(); },
        update: (r: any, d: any) => { hasWritten = true; return r.update(d); },
        set: (r: any, d: any, o?: any) => { hasWritten = true; return r.set(d, o); },
      }));
      txQueue = res.catch(() => {});
      return res;
    },
  },
}));

describe('Admin MFA API test suite (SPEC §10 / PLAN batch 1b)', () => {
  const secretKey = '0123456789abcdef0123456789abcdef';
  const reqJson = (url: string, body?: any) =>
    new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = secretKey;
    mockVerifyAdmin.mockResolvedValue({ uid: 'u1', email: 'admin@cobil.kr', role: 'admin', superAdmin: false, authTime: 1700000000, mfa: { outcome: 'challenge' } });
  });

  afterEach(() => { process.env.ADMIN_MFA_ENCRYPTION_SECRET = secretKey; });

  it('1. verify: 미인증 401 / env 미설정 503 / 틀린 코드 400 & claims 0회', async () => {
    mockVerifyAdmin.mockRejectedValueOnce(new Error('AUTH_MISSING'));
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: '123456' }))).status).toBe(401);
    delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: '123456' }))).status).toBe(503);
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = secretKey;
    const totpSec = generateTotpSecret();
    store.set('Admins/u1/Private/mfa', { secret_enc: encryptMfaSecret(totpSec), fail_count: 0 });
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: '000000' }))).status).toBe(400);
    expect(mockSetCustomClaims).not.toHaveBeenCalled();
    expect(store.get('Admins/u1/Private/mfa').fail_count).toBe(1);
  });

  it('2. verify: 성공 시 claim 1회(보존) & 실패 누적 10회 잠금(429) & 재사용 차단', async () => {
    const totpSec = generateTotpSecret();
    const curStep = Math.floor(Date.now() / 30000);
    const validCode = generateTotpToken(totpSec, curStep);
    store.set('Admins/u1/Private/mfa', { secret_enc: encryptMfaSecret(totpSec), fail_count: 0, last_totp_step: 0 });
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: validCode }))).status).toBe(200);
    expect(mockSetCustomClaims).toHaveBeenCalledWith('u1', expect.objectContaining({ existingClaim: 'ok', admin_mfa_auth_time: 1700000000 }));
    expect(store.get('Admins/u1/Private/mfa').fail_count).toBe(0);
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: validCode }))).status).toBe(400);
    store.set('Admins/u1/Private/mfa', { secret_enc: encryptMfaSecret(totpSec), fail_count: 9 });
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: '000000' }))).status).toBe(429);
    mockSetCustomClaims.mockClear();
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: generateTotpToken(totpSec, curStep + 1) }))).status).toBe(429);
    expect(mockSetCustomClaims).not.toHaveBeenCalled();
  });

  it('2-1. 동시 실패 10건(트랜잭션 목, 쓰기 뒤 get 이면 throw) -> fail_count 10 & 잠금', async () => {
    const totpSec = generateTotpSecret();
    store.set('Admins/u1/Private/mfa', { secret_enc: encryptMfaSecret(totpSec), fail_count: 0 });
    const reqs = Array.from({ length: 10 }, () => POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: '000000' })));
    const results = await Promise.all(reqs);
    expect(results.some((r) => r.status === 429)).toBe(true);
    expect(store.get('Admins/u1/Private/mfa').fail_count).toBe(10);
    expect(store.get('Admins/u1/Private/mfa').locked_until).toBeDefined();
  });

  it('2-2. 같은 TOTP 스텝 두 번(동시 호출 포함) -> 두 번째 거부', async () => {
    const totpSec = generateTotpSecret();
    const curStep = Math.floor(Date.now() / 30000);
    const validCode = generateTotpToken(totpSec, curStep);
    store.set('Admins/u1/Private/mfa', { secret_enc: encryptMfaSecret(totpSec), fail_count: 0, last_totp_step: 0 });
    const [r1, r2] = await Promise.all([
      POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: validCode })),
      POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: validCode })),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 400]);
  });

  it('3. verify: 백업코드 1회용 소모 & 동일 코드 재시도 400', async () => {
    const totpSec = generateTotpSecret();
    const rawBackup = 'A1B2C3D4E5';
    store.set('Admins/u1/Private/mfa', { secret_enc: encryptMfaSecret(totpSec), backup_code_hashes: [hashBackupCode(rawBackup)], fail_count: 0 });
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: rawBackup }))).status).toBe(200);
    expect(store.get('Admins/u1/Private/mfa').backup_code_hashes.length).toBe(0);
    expect((await POST_VERIFY(reqJson('http://localhost/api/admin/mfa/verify', { code: rawBackup }))).status).toBe(400);
  });

  it('4. enroll: pending 없음 400 / 만료 400 / 틀린 코드 400 & 쓰기 0 / 성공 시 해시만 저장', async () => {
    expect((await POST_ENROLL(reqJson('http://localhost/api/admin/mfa/enroll', { code: '123456' }))).status).toBe(400);
    const totpSec = generateTotpSecret();
    store.set('Admins/u1/Private/mfa', { pending_secret_enc: encryptMfaSecret(totpSec), pending_created_at: new Date(Date.now() - 700000) });
    expect((await POST_ENROLL(reqJson('http://localhost/api/admin/mfa/enroll', { code: '123456' }))).status).toBe(400);
    store.set('Admins/u1/Private/mfa', { pending_secret_enc: encryptMfaSecret(totpSec), pending_created_at: new Date() });
    store.set('Admins/u1', { mfa_enabled: false });
    expect((await POST_ENROLL(reqJson('http://localhost/api/admin/mfa/enroll', { code: '000000' }))).status).toBe(400);
    expect(store.get('Admins/u1').mfa_enabled).toBe(false);
    const curCode = generateTotpToken(totpSec, Math.floor(Date.now() / 30000));
    const resOk = await POST_ENROLL(reqJson('http://localhost/api/admin/mfa/enroll', { code: curCode }));
    expect(resOk.status).toBe(200);
    const body = await resOk.json();
    expect(body.backupCodes.length).toBe(10);
    expect(store.get('Admins/u1').mfa_enabled).toBe(true);
    expect(store.get('Admins/u1/Private/mfa').backup_code_hashes.includes(body.backupCodes[0])).toBe(false);
  });

  it('5. setup & backup-codes & status: 등록자 outcome!=ok 시 401 / 정상 시 비밀 발급 및 백업코드 재발급', async () => {
    const resStatus = await GET_STATUS(new Request('http://localhost/api/admin/mfa/status'));
    expect(resStatus.status).toBe(200);
    expect((await resStatus.json()).outcome).toBeDefined();
    store.set('Admins/u1', { mfa_enabled: true });
    expect((await POST_SETUP(reqJson('http://localhost/api/admin/mfa/setup'))).status).toBe(401);
    mockVerifyAdmin.mockResolvedValueOnce({ uid: 'u1', email: 'a@cobil.kr', superAdmin: false, mfa: { outcome: 'ok' } });
    const resSetup = await POST_SETUP(reqJson('http://localhost/api/admin/mfa/setup'));
    expect(resSetup.status).toBe(200);
    expect((await resSetup.json()).secret).toBeDefined();
    mockVerifyAdmin.mockResolvedValueOnce({ uid: 'u1', email: 'a@cobil.kr', superAdmin: false, mfa: { outcome: 'challenge' } });
    expect((await POST_BACKUP(reqJson('http://localhost/api/admin/mfa/backup-codes'))).status).toBe(401);
    mockVerifyAdmin.mockResolvedValueOnce({ uid: 'u1', email: 'a@cobil.kr', superAdmin: false, mfa: { outcome: 'ok' } });
    store.set('Admins/u1/Private/mfa', { secret_enc: 'dummy_enc' });
    const resBackup = await POST_BACKUP(reqJson('http://localhost/api/admin/mfa/backup-codes'));
    expect(resBackup.status).toBe(200);
    expect((await resBackup.json()).backupCodes.length).toBe(10);
  });

  it('6. reset: 비 superAdmin 403 / 본인 403 / superAdmin -> 삭제 & mfa_enabled false & 감사 1회', async () => {
    mockVerifyAdmin.mockResolvedValueOnce({ uid: 'u1', email: 'a@cobil.kr', superAdmin: false, mfa: { outcome: 'ok' } });
    expect((await POST_RESET(reqJson('http://localhost/api/admin/mfa/reset', { targetUid: 'u2' }))).status).toBe(403);
    mockVerifyAdmin.mockResolvedValueOnce({ uid: 'u1', email: 'a@cobil.kr', superAdmin: true, mfa: { outcome: 'ok' } });
    expect((await POST_RESET(reqJson('http://localhost/api/admin/mfa/reset', { targetUid: 'u1' }))).status).toBe(403);
    mockVerifyAdmin.mockResolvedValueOnce({ uid: 'u1', email: 'a@cobil.kr', superAdmin: true, mfa: { outcome: 'ok' } });
    store.set('Admins/u2', { mfa_enabled: true });
    store.set('Admins/u2/Private/mfa', { secret_enc: 'enc' });
    const resReset = await POST_RESET(reqJson('http://localhost/api/admin/mfa/reset', { targetUid: 'u2' }));
    expect(resReset.status).toBe(200);
    expect(store.has('Admins/u2/Private/mfa')).toBe(false);
    expect(store.get('Admins/u2').mfa_enabled).toBe(false);
    expect(mockLogAuditEvent).toHaveBeenCalledWith('ADMIN_MFA_RESET', expect.anything(), { targetUid: 'u2' });
  });

  it('7. 허용목록 & 규칙 & 태그길이 & 게이트판정 순수함수 검증', () => {
    const root = process.cwd();
    const scanDir = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name);
      return e.isDirectory() && !['node_modules', '.next'].includes(e.name) ? scanDir(full) : e.isFile() && e.name.endsWith('.ts') ? [full] : [];
    });
    const violating = scanDir(path.join(root, 'src/app')).filter((f) => fs.readFileSync(f, 'utf8').includes('mfaPending') && !f.replace(/\\/g, '/').includes('/api/admin/mfa/'));
    expect(violating).toEqual([]);
    const rulesPath = fs.existsSync(path.join(root, 'firestore.rules'))
      ? path.join(root, 'firestore.rules')
      : path.join(root, '../../firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');
    const adminsBlockMatch = rules.match(/match\s+\/Admins\/\{userId\}\s*\{([\s\S]*?)\}/);
    expect(adminsBlockMatch).toBeDefined();
    expect(adminsBlockMatch![1].includes('match /')).toBe(false);

    expect(() => decryptMfaSecret('0123456789abcdef0123456789abcdef:0123456789abcdef:0123')).toThrow('ADMIN_MFA_DECRYPT_FAILED');

    expect(deriveMfaUiState(null, 'Network error')).toBe('error');
    expect(deriveMfaUiState({ configured: false, outcome: 'ok', enrolled: true, grace: null, backupCodesLeft: null })).toBe('not_configured');
    expect(deriveMfaUiState({ configured: false, outcome: 'enroll', enrolled: false, grace: null, backupCodesLeft: null })).toBe('not_configured');
  });
});
