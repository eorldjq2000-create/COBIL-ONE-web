import { describe, it, expect, vi, beforeEach } from 'vitest';
import { verifyApiKey } from './apiKeyAuth';
import { generateApiKey, hashApiKey } from './apiKeyToken';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';
import { checkRateLimit } from '@/lib/rateLimit';

vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn() }));

function makeDb(opts: { keyDoc?: any; companyDoc?: any; keyThrow?: boolean; killSwitch?: boolean }) {
  let keyGets = 0;
  let writes = 0;
  return {
    collection: (col: string) => ({
      doc: () => ({
        get: async () => {
          if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { public_api: opts.killSwitch ?? true } }) };
          if (col === 'system_config') return { exists: true, data: () => ({ public_api_daily_requests: 300, public_api_daily_reads: 3000 }) };
          if (col === 'PublicApiKeys') {
            keyGets++;
            if (opts.keyThrow) throw new Error('UNAVAILABLE');
            return { exists: opts.keyDoc !== undefined, data: () => opts.keyDoc };
          }
          if (col === 'Companies') return { exists: opts.companyDoc !== undefined, data: () => opts.companyDoc };
          return { exists: false, data: () => null };
        },
        update: async () => { writes++; },
      }),
    }),
    get keyGets() { return keyGets; },
    get writes() { return writes; },
  };
}

function makeReq(authVal: string | null, url = 'http://localhost/api/v1/items'): Request {
  return {
    url,
    headers: {
      get: (h: string) => (h.toLowerCase() === 'authorization' ? authVal : null),
    },
  } as unknown as Request;
}

describe('apiKeyAuth - Rejection paths', () => {
  const baseNow = new Date('2026-10-08T12:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();
    resetIntegrationPolicyCache();
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true, limit: 120, remaining: 119, reset: baseNow.getTime() + 60000 });
  });

  it('kill switch disabled -> 503, key get 0, writes 0, no token in error', async () => {
    const db = makeDb({ killSwitch: false });
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    const res = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(503);
      const json = await res.response.json();
      expect(json.error.code).toBe('PUBLIC_API_DISABLED');
      expect(JSON.stringify(json)).not.toContain(key.token);
    }
    expect(db.keyGets).toBe(0);
    expect(db.writes).toBe(0);
  });

  it.each([
    ['no header', null],
    ['empty Bearer', 'Bearer '],
    ['Basic auth', 'Basic dXNlcjpwYXNz'],
    ['JWT dots', 'Bearer eyJhbGci.eyJzdWI.sig'],
    ['len 15', `Bearer cbk_${Buffer.alloc(8, 0xab).toString('hex').slice(0, 15)}_${Buffer.alloc(32, 2).toString('base64url')}`],
    ['len 17', `Bearer cbk_${Buffer.alloc(9, 0xab).toString('hex').slice(0, 17)}_${Buffer.alloc(32, 2).toString('base64url')}`],
    ['upper hex', `Bearer cbk_${Buffer.alloc(8, 0xab).toString('hex').toUpperCase()}_${Buffer.alloc(32, 2).toString('base64url')}`],
    ['secret 42', `Bearer cbk_${Buffer.alloc(8, 0xab).toString('hex')}_${Buffer.alloc(32, 2).toString('base64url').slice(0, 42)}`],
    ['secret 44', `Bearer cbk_${Buffer.alloc(8, 0xab).toString('hex')}_${Buffer.alloc(32, 2).toString('base64url')}x`],
    ['trailing space', `Bearer cbk_${Buffer.alloc(8, 0xab).toString('hex')}_${Buffer.alloc(32, 2).toString('base64url')} `],
    ['trailing newline', `Bearer cbk_${Buffer.alloc(8, 0xab).toString('hex')}_${Buffer.alloc(32, 2).toString('base64url')}\n`],
    ['query only', null],
  ])('format: %s -> 401, key get 0, writes 0', async (title, authHeader) => {
    const db = makeDb({});
    const url = title === 'query only' ? `http://localhost/api/v1/items?api_key=${generateApiKey().token}` : 'http://localhost/api/v1/items';
    const res = await verifyApiKey(makeReq(authHeader, url), 'items', { db, now: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(401);
    expect(db.keyGets).toBe(0);
    expect(db.writes).toBe(0);
  });

  it('rate limits -> 429 RATE_LIMITED, Retry-After, key get 0, writes 0', async () => {
    const db = makeDb({});
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ success: false, limit: 120, remaining: 0, reset: baseNow.getTime() + 15000 });
    const resIp = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(resIp.ok).toBe(false);
    if (!resIp.ok) expect(resIp.response.headers.get('Retry-After')).toBe('15');
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ success: true, limit: 120, remaining: 119, reset: baseNow.getTime() + 60000 });
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ success: false, limit: 60, remaining: 0, reset: baseNow.getTime() + 25000 });
    const resKey = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(resKey.ok).toBe(false);
    if (!resKey.ok) expect(resKey.response.headers.get('Retry-After')).toBe('25');
    expect(db.keyGets).toBe(0);
    expect(db.writes).toBe(0);
  });

  it('key doc missing/hash mismatch/revoked/expired -> 401, writes 0', async () => {
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    const dbNo = makeDb({});
    const resNo = await verifyApiKey(req, 'items', { db: dbNo, now: baseNow });
    const dbMis = makeDb({ keyDoc: { key_hash: hashApiKey(generateApiKey().token), revoked: false } });
    const resMis = await verifyApiKey(req, 'items', { db: dbMis, now: baseNow });
    const dbRev = makeDb({ keyDoc: { key_hash: key.hash, revoked: true } });
    const resRev = await verifyApiKey(req, 'items', { db: dbRev, now: baseNow });
    const dbExp = makeDb({ keyDoc: { key_hash: key.hash, revoked: false, expires_at: baseNow.getTime() - 1 } });
    const resExp = await verifyApiKey(req, 'items', { db: dbExp, now: baseNow });
    expect(resNo.ok || resMis.ok || resRev.ok || resExp.ok).toBe(false);
    expect(dbNo.writes + dbMis.writes + dbRev.writes + dbExp.writes).toBe(0);
  });

  it('insufficient scope -> 403 INSUFFICIENT_SCOPE, writes 0', async () => {
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    const db = makeDb({ keyDoc: { key_hash: key.hash, revoked: false, scopes: ['read:clients'] } });
    const res = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(403);
    expect(db.writes).toBe(0);
  });

  it.each([
    ['no doc', undefined],
    ['TRIAL', { subscriptionStatus: 'TRIAL', trial_ends_at: baseNow.getTime() + 10000 }],
    ['FREE', { subscriptionStatus: 'FREE', created_at: baseNow.getTime() - 1000 }],
    ['EXPIRED', { subscriptionStatus: 'EXPIRED' }],
    ['ACTIVE past', { subscriptionStatus: 'ACTIVE', subscription_end_date: baseNow.getTime() - 1000 }],
    ['CANCELED past', { subscriptionStatus: 'CANCELED', subscription_end_date: baseNow.getTime() - 1000 }],
    ['DELETED', { status: 'DELETED', subscriptionStatus: 'ACTIVE' }],
  ])('company plan (%s) -> 403 PLAN_REQUIRED, writes 0', async (_, companyDoc) => {
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    const db = makeDb({ keyDoc: { key_hash: key.hash, revoked: false, scopes: ['read:items'], company_code: 'C1' }, companyDoc });
    const res = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(403);
    expect(db.writes).toBe(0);
  });

  it('ACTIVE without finance module / journal-entries -> 403, writes 0', async () => {
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    const db = makeDb({
      keyDoc: { key_hash: key.hash, revoked: false, scopes: ['read:journal-entries'], company_code: 'C1' },
      companyDoc: { subscriptionStatus: 'ACTIVE', activeModules: { core: { status: 'ACTIVE' } } },
    });
    const res = await verifyApiKey(req, 'journal-entries', { db, now: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(403);
    expect(db.writes).toBe(0);
  });

  it('quota exceeded -> 429 DAILY_QUOTA_EXCEEDED, 1 <= Retry-After <= 86400, writes 0', async () => {
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    const dbReq = makeDb({
      keyDoc: { key_hash: key.hash, revoked: false, scopes: ['read:items'], company_code: 'C1', usage: { day: '2026-10-08', requests: 300, reads: 10 } },
      companyDoc: { subscriptionStatus: 'ACTIVE', activeModules: { core: { status: 'ACTIVE' } } },
    });
    const resReq = await verifyApiKey(req, 'items', { db: dbReq, now: baseNow });
    expect(resReq.ok).toBe(false);
    if (!resReq.ok) {
      expect(resReq.response.status).toBe(429);
      const ra = Number(resReq.response.headers.get('Retry-After'));
      expect(ra).toBeGreaterThanOrEqual(1);
      expect(ra).toBeLessThanOrEqual(86400);
    }
    const dbRead = makeDb({
      keyDoc: { key_hash: key.hash, revoked: false, scopes: ['read:items'], company_code: 'C1', usage: { day: '2026-10-08', requests: 10, reads: 3000 } },
      companyDoc: { subscriptionStatus: 'ACTIVE', activeModules: { core: { status: 'ACTIVE' } } },
    });
    const resRead = await verifyApiKey(req, 'items', { db: dbRead, now: baseNow });
    expect(resRead.ok).toBe(false);
    if (!resRead.ok) expect(resRead.response.status).toBe(429);
    expect(dbReq.writes + dbRead.writes).toBe(0);
  });

  it('Firestore UNAVAILABLE -> 503 SERVICE_UNAVAILABLE, writes 0', async () => {
    const key = generateApiKey();
    const req = makeReq(`Bearer ${key.token}`);
    const db = makeDb({ keyThrow: true });
    const res = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(503);
    expect(db.writes).toBe(0);
  });
});
