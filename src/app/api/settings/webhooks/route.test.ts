import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import dns from 'node:dns';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';

const testEnvKey = Buffer.alloc(32, 0x61).toString('hex');
const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkRateLimit: vi.fn(),
  isAllowedOrigin: vi.fn(), logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('node:dns', async () => {
  const actual = await vi.importActual<typeof import('node:dns')>('node:dns');
  return { ...actual, default: { ...actual, promises: { lookup: vi.fn() } }, promises: { lookup: vi.fn() } };
});

import { GET, POST } from './route';

function makeMockDb(opts: { killSwitch?: boolean; companyData?: any; configData?: any; maxEndpoints?: number; deliveries?: any[] }) {
  let writeCount = 0;
  let hasWritten = false;
  let currentConfig = opts.configData ? JSON.parse(JSON.stringify(opts.configData)) : undefined;
  const tx = {
    get: async () => {
      if (hasWritten) throw new Error('Transaction read after write forbidden');
      return { exists: currentConfig !== undefined, data: () => currentConfig };
    },
    set: (_ref: any, d: any) => { hasWritten = true; writeCount++; currentConfig = { ...(currentConfig || {}), ...d }; },
    update: (_ref: any, d: any) => {
      hasWritten = true; writeCount++;
      if (!currentConfig) currentConfig = {};
      if (!currentConfig.endpoints) currentConfig.endpoints = {};
      for (const [k, v] of Object.entries(d)) {
        if (k.startsWith('endpoints.')) currentConfig.endpoints[k.slice('endpoints.'.length)] = v;
      }
    },
  };
  return {
    collection: (col: string) => ({
      doc: () => ({
        get: async () => {
          if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { customer_webhook: opts.killSwitch ?? true } }) };
          if (col === 'system_config') return { exists: true, data: () => ({ webhook_max_endpoints: opts.maxEndpoints ?? 3 }) };
          if (col === 'Companies') return { exists: opts.companyData !== undefined, data: () => opts.companyData };
          if (col === 'WebhookConfigs') return { exists: currentConfig !== undefined, data: () => currentConfig };
          return { exists: false, data: () => null };
        },
        collection: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: (opts.deliveries || []).map((d) => ({ id: 'del1', data: () => d })) }) }) }) }),
      }),
    }),
    runTransaction: async (cb: any) => cb(tx),
    get writeCount() { return writeCount; },
  };
}

function req(method: string, body?: any, origin = 'http://localhost:3000') {
  return new NextRequest('http://localhost:3000/api/settings/webhooks', {
    method, headers: { 'Content-Type': 'application/json', origin },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('/api/settings/webhooks route', () => {
  beforeEach(() => {
    vi.clearAllMocks(); resetIntegrationPolicyCache();
    process.env.WEBHOOK_SECRET_KEY = testEnvKey;
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.verifyUser.mockResolvedValue({ uid: 'u_master', userData: { company_code: 'CO1', role: 'master' } });
    (dns.promises.lookup as any).mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  });

  it('GET: non-representative 403, rate-limited 429, success with no-store and enabled status', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, configData: { endpoints: {} } });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { company_code: 'CO1', role: 'staff', rank: '사원' } });
    expect((await GET(req('GET'))).status).toBe(403);

    mocks.checkRateLimit.mockResolvedValueOnce({ success: false });
    expect((await GET(req('GET'))).status).toBe(429);

    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const data = await res.json();
    expect(data.enabled).toBe(true); expect(data.plan_paid).toBe(true);
  });

  it('GET succeeds even if kill switch is disabled', async () => {
    const db = makeMockDb({ killSwitch: false, companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    expect((await res.json()).enabled).toBe(false);
  });

  it('POST: non-representative 403, origin disallowed 403, rate-limited 429 -> write 0', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { company_code: 'CO1', role: 'staff', rank: '사원' } });
    expect((await POST(req('POST', { url: 'https://ex.com', events: ['sales_order.confirmed'] }))).status).toBe(403);
    expect(db.writeCount).toBe(0);

    mocks.isAllowedOrigin.mockReturnValueOnce(false);
    expect((await POST(req('POST', { url: 'https://ex.com', events: ['sales_order.confirmed'] }, 'https://evil.com'))).status).toBe(403);
    expect(db.writeCount).toBe(0);

    mocks.checkRateLimit.mockResolvedValueOnce({ success: false });
    expect((await POST(req('POST', { url: 'https://ex.com', events: ['sales_order.confirmed'] }))).status).toBe(429);
    expect(db.writeCount).toBe(0);
  });

  it('POST body validation errors -> 400, write 0', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);

    const invalidBodies = [
      { url: 'https://ex.com', events: [] },
      { url: 'https://ex.com', events: ['unknown'] },
      { url: 'https://ex.com', events: ['webhook.test'] },
      { url: 'https://ex.com', events: ['sales_order.confirmed'], unknownKey: 1 },
      { events: ['sales_order.confirmed'] },
    ];
    for (const b of invalidBodies) {
      const res = await POST(req('POST', b));
      expect(res.status).toBe(400);
    }
    expect(db.writeCount).toBe(0);
  });

  it('POST rejection: switch off 503, trial 403, key missing 503, URL 400, limit 409 -> write 0', async () => {
    const dbSwitchOff = makeMockDb({ killSwitch: false, companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(dbSwitchOff);
    const rSwitch = await POST(req('POST', { url: 'https://ex.com', events: ['sales_order.confirmed'] }));
    expect(rSwitch.status).toBe(503); expect((await rSwitch.json()).error).toBe('WEBHOOKS_DISABLED');
    expect(dbSwitchOff.writeCount).toBe(0);

    resetIntegrationPolicyCache();
    const dbTrial = makeMockDb({ companyData: { subscriptionStatus: 'EXPIRED' } });
    mocks.getAdminDb.mockReturnValue(dbTrial);
    const rTrial = await POST(req('POST', { url: 'https://ex.com', events: ['sales_order.confirmed'] }));
    expect(rTrial.status).toBe(403); expect((await rTrial.json()).error).toBe('PLAN_REQUIRED');
    expect(dbTrial.writeCount).toBe(0);

    delete process.env.WEBHOOK_SECRET_KEY;
    const dbKey = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(dbKey);
    const rKey = await POST(req('POST', { url: 'https://ex.com', events: ['sales_order.confirmed'] }));
    expect(rKey.status).toBe(503); expect((await rKey.json()).error).toBe('WEBHOOK_KEY_MISSING');
    expect(dbKey.writeCount).toBe(0);
    process.env.WEBHOOK_SECRET_KEY = testEnvKey;

    const dbUrl = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(dbUrl);
    const rUrl = await POST(req('POST', { url: 'http://example.com/h', events: ['sales_order.confirmed'] }));
    expect(rUrl.status).toBe(400); expect((await rUrl.json()).error).toBe('URL_NOT_ALLOWED');
    expect(dbUrl.writeCount).toBe(0);

    const fullCfg = { endpoints: { ep1: {}, ep2: {}, ep3: {} } };
    const dbLimit = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, configData: fullCfg, maxEndpoints: 3 });
    mocks.getAdminDb.mockReturnValue(dbLimit);
    const rLimit = await POST(req('POST', { url: 'https://ex.com', events: ['sales_order.confirmed'] }));
    expect(rLimit.status).toBe(409); expect((await rLimit.json()).error).toBe('ENDPOINT_LIMIT_REACHED');
    expect(dbLimit.writeCount).toBe(0);
  });

  it('POST success: 200, returns endpoint & secret, secret 32-char b64, no-store', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await POST(req('POST', { url: 'https://hooks.example.com/target?param=1', events: ['sales_order.confirmed'] }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const data = await res.json();
    expect(data.secret).toMatch(/^whsec_[A-Za-z0-9+/]{32}$/);
    expect(data.endpoint.url_display).toBe('https://hooks.example.com/target');
    expect(data.endpoint.events).toEqual(['sales_order.confirmed']);
    expect(db.writeCount).toBe(1);
  });
});
