import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createHash, randomBytes } from 'crypto';
import { API_KEY_RE } from '@/lib/publicApi/apiKeyToken';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkRateLimit: vi.fn(),
  isAllowedOrigin: vi.fn(), logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { GET, POST } from './route';

function makeMockDb(opts: { killSwitch?: boolean; companyData?: any; keysDocs?: any[] }) {
  let writeCount = 0;
  const created: any[] = [];
  const tx = {
    get: async () => ({ docs: (opts.keysDocs || []).map((d) => ({ id: d.id || randomBytes(8).toString('hex'), data: () => d })) }),
    create: (ref: any, d: any) => { writeCount++; created.push({ ref, d }); },
  };
  return {
    collection: (name: string) => ({
      doc: (id: string) => ({
        id,
        get: async () => {
          if (name === 'System_Config') return { exists: true, data: () => ({ kill_switches: { public_api: opts.killSwitch ?? true } }) };
          if (name === 'system_config') return { exists: true, data: () => ({ public_api_daily_requests: 300, public_api_daily_reads: 3000 }) };
          if (name === 'Companies') return { exists: opts.companyData !== undefined, data: () => opts.companyData };
          return { exists: false, data: () => null };
        },
      }),
      where: () => ({
        get: async () => ({ docs: (opts.keysDocs || []).map((d) => ({ id: d.id || randomBytes(8).toString('hex'), data: () => d })) }),
      }),
    }),
    runTransaction: async (cb: any) => cb(tx),
    get writeCount() { return writeCount; },
    get created() { return created; },
  };
}

function req(method: string, body?: any, origin = 'http://localhost:3000') {
  return new NextRequest('http://localhost:3000/api/settings/api-keys', {
    method, headers: { 'Content-Type': 'application/json', origin },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('/api/settings/api-keys route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetIntegrationPolicyCache();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.verifyUser.mockResolvedValue({ uid: 'u_master', userData: { company_code: 'CO1', role: 'master' } });
  });

  it('사원·부장 → 403, 쓰기 0', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { company_code: 'CO1', role: 'staff', rank: '사원' } });
    expect((await POST(req('POST', { name: 'Key', scopes: ['read:items'], expires_in_days: 30 }))).status).toBe(403);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_mgr', userData: { company_code: 'CO1', role: 'manager', rank: '부장' } });
    expect((await POST(req('POST', { name: 'Key', scopes: ['read:items'], expires_in_days: 30 }))).status).toBe(403);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { company_code: 'CO1', role: 'staff', rank: '사원' } });
    expect((await GET(req('GET'))).status).toBe(403);
    expect(db.writeCount).toBe(0);
  });

  it('출처 불일치 → 403, 쓰기 0', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);
    mocks.isAllowedOrigin.mockReturnValue(false);
    const res = await POST(req('POST', { name: 'Key', scopes: ['read:items'], expires_in_days: 30 }, 'https://evil.attacker.com'));
    expect(res.status).toBe(403);
    expect(db.writeCount).toBe(0);
  });

  it('체험 → 403 PLAN_REQUIRED, 쓰기 0', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'EXPIRED' } });
    mocks.getAdminDb.mockReturnValue(db);
    const res = await POST(req('POST', { name: 'Key', scopes: ['read:items'], expires_in_days: 30 }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('PLAN_REQUIRED');
    expect(db.writeCount).toBe(0);
  });

  it('스위치 꺼짐 → 503, 쓰기 0', async () => {
    const db = makeMockDb({ killSwitch: false, companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);
    const res = await POST(req('POST', { name: 'Key', scopes: ['read:items'], expires_in_days: 30 }));
    expect(res.status).toBe(503);
    expect(db.writeCount).toBe(0);
  });

  it('name이 빈문자열·41자·숫자 → 400', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);
    for (const badName of ['', 'a'.repeat(41), 9999]) {
      expect((await POST(req('POST', { name: badName, scopes: ['read:items'], expires_in_days: 30 }))).status).toBe(400);
      expect(db.writeCount).toBe(0);
    }
  });

  it('scopes가 빈배열·모르는값·중복·문자열 → 400', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);
    for (const badScopes of [[], ['unknown:scope'], ['read:items', 'read:items'], 'read:items']) {
      expect((await POST(req('POST', { name: 'K', scopes: badScopes, expires_in_days: 30 }))).status).toBe(400);
      expect(db.writeCount).toBe(0);
    }
  });

  it('expires 45·730·없음 및 모르는 키 → 400', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);
    for (const badExp of [45, 730, undefined]) {
      const body: any = { name: 'K', scopes: ['read:items'] };
      if (badExp !== undefined) body.expires_in_days = badExp;
      expect((await POST(req('POST', body))).status).toBe(400);
    }
    const resUnknown = await POST(req('POST', { name: 'K', scopes: ['read:items'], expires_in_days: 30, unexpected_field: 1 }));
    expect(resUnknown.status).toBe(400);
    expect(db.writeCount).toBe(0);
  });

  it('활성 2개 → 409 KEY_LIMIT_REACHED, 쓰기 0(폐기·만료 키는 세지 않음)', async () => {
    const future = new Date(Date.now() + 864000000);
    const db = makeMockDb({
      companyData: { subscriptionStatus: 'ACTIVE' },
      keysDocs: [{ id: 'k1', revoked: false, expires_at: future }, { id: 'k2', revoked: false, expires_at: future }],
    });
    mocks.getAdminDb.mockReturnValue(db);
    const res = await POST(req('POST', { name: 'K3', scopes: ['read:items'], expires_in_days: 30 }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('KEY_LIMIT_REACHED');
    expect(db.writeCount).toBe(0);
  });

  it('성공 → 토큰 정규식 검증, hash sha256 일치, 문서에 토큰/secret 없음, no-store 헤더, WORM 인자에 토큰/hash 없음', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, keysDocs: [] });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await POST(req('POST', { name: 'MainKey', scopes: ['read:items', 'read:clients'], expires_in_days: 90 }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const body = await res.json();
    expect(API_KEY_RE.test(body.token)).toBe(true);
    const expectedHash = createHash('sha256').update(body.token).digest('hex');
    const stored = db.created[0].d;
    expect(stored.key_hash).toBe(expectedHash);
    expect(stored.token).toBeUndefined();
    expect(stored.secret).toBeUndefined();

    const wormArg = mocks.logWORMEvent.mock.calls[0][0];
    expect(wormArg.token).toBeUndefined();
    expect(wormArg.hash).toBeUndefined();
    expect(wormArg.after_state).toEqual({
      name: 'MainKey', scopes: ['read:items', 'read:clients'], expires_at: expect.any(String),
    });
  });

  it('GET 응답에 hash·token이 없고, 날짜가 바뀐 usage는 0으로 보인다', async () => {
    const db = makeMockDb({
      companyData: { subscriptionStatus: 'ACTIVE' },
      keysDocs: [{
        id: 'k1', name: 'ExistingKey', last4: '9999', scopes: ['read:items'],
        key_hash: randomBytes(32).toString('hex'), token: randomBytes(24).toString('base64url'),
        usage: { day: '2020-01-01', requests: 100, reads: 1000 },
      }],
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const body = await res.json();
    expect(body.keys.length).toBe(1);
    const key = body.keys[0];
    expect((key as any).hash).toBeUndefined();
    expect((key as any).key_hash).toBeUndefined();
    expect((key as any).token).toBeUndefined();
    expect(key.usage.requests).toBe(0);
    expect(key.usage.reads).toBe(0);
  });
});
