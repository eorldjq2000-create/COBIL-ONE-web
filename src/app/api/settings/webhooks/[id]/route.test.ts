import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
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

import { PATCH, DELETE } from './route';

function makeMockDb(opts: { killSwitch?: boolean; companyData?: any; configData?: any }) {
  let writeCount = 0;
  let hasWritten = false;
  let currentConfig = opts.configData ? JSON.parse(JSON.stringify(opts.configData)) : undefined;
  const updates: Record<string, any>[] = [];
  const tx = {
    get: async () => {
      if (hasWritten) throw new Error('Transaction read after write forbidden');
      return { exists: currentConfig !== undefined, data: () => currentConfig };
    },
    update: (_ref: any, d: any) => {
      hasWritten = true; writeCount++; updates.push(d);
      if (!currentConfig) currentConfig = {};
      if (!currentConfig.endpoints) currentConfig.endpoints = {};
      for (const [k, v] of Object.entries(d)) {
        if (k.startsWith('endpoints.')) {
          const id = k.slice('endpoints.'.length).split('.')[0];
          if (typeof v === 'object' && v && (v as any)._methodName === 'delete') delete currentConfig.endpoints[id];
          else if (k.includes('.')) { const sub = k.split('.')[2] || k.split('.')[1]; currentConfig.endpoints[id] = { ...(currentConfig.endpoints[id] || {}), [sub]: v }; }
          else if (typeof v === 'object' && v) currentConfig.endpoints[id] = { ...(currentConfig.endpoints[id] || {}), ...(v as any) };
        }
      }
    },
  };
  return {
    collection: (col: string) => ({
      doc: () => ({
        get: async () => {
          if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { customer_webhook: opts.killSwitch ?? true } }) };
          if (col === 'Companies') return { exists: opts.companyData !== undefined, data: () => opts.companyData };
          if (col === 'WebhookConfigs') return { exists: currentConfig !== undefined, data: () => currentConfig };
          return { exists: false, data: () => null };
        },
      }),
    }),
    runTransaction: async (cb: any) => cb(tx),
    get writeCount() { return writeCount; },
    get updates() { return updates; },
  };
}

function req(method: string, id: string, body?: any, origin = 'http://localhost:3000') {
  return new NextRequest(`http://localhost:3000/api/settings/webhooks/${id}`, {
    method, headers: { 'Content-Type': 'application/json', origin },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('/api/settings/webhooks/[id] route', () => {
  const validId = 'ep0123456789ab';
  beforeEach(() => {
    vi.clearAllMocks(); resetIntegrationPolicyCache();
    process.env.WEBHOOK_SECRET_KEY = testEnvKey;
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.verifyUser.mockResolvedValue({ uid: 'u_master', userData: { company_code: 'CO1', role: 'master' } });
  });

  it('PATCH: non-rep 403, origin disallowed 403, rate 429, invalid id 400 -> write 0', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { company_code: 'CO1', role: 'staff', rank: '사원' } });
    expect((await PATCH(req('PATCH', validId, { status: 'ACTIVE' }), { params: Promise.resolve({ id: validId }) })).status).toBe(403);

    mocks.isAllowedOrigin.mockReturnValueOnce(false);
    expect((await PATCH(req('PATCH', validId, { status: 'ACTIVE' }, 'https://evil.com'), { params: Promise.resolve({ id: validId }) })).status).toBe(403);

    mocks.checkRateLimit.mockResolvedValueOnce({ success: false });
    expect((await PATCH(req('PATCH', validId, { status: 'ACTIVE' }), { params: Promise.resolve({ id: validId }) })).status).toBe(429);

    expect((await PATCH(req('PATCH', 'invalid-id', { status: 'ACTIVE' }), { params: Promise.resolve({ id: 'invalid-id' }) })).status).toBe(400);
    expect(db.writeCount).toBe(0);
  });

  it('PATCH body validations: unknown key 400, empty body 400 -> write 0', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    mocks.getAdminDb.mockReturnValue(db);

    expect((await PATCH(req('PATCH', validId, { url: 'https://new.com' }), { params: Promise.resolve({ id: validId }) })).status).toBe(400);
    expect((await PATCH(req('PATCH', validId, {}), { params: Promise.resolve({ id: validId }) })).status).toBe(400);
    expect((await PATCH(req('PATCH', validId, { status: 'INVALID' }), { params: Promise.resolve({ id: validId }) })).status).toBe(400);
    expect(db.writeCount).toBe(0);
  });

  it('PATCH: trial company ACTIVE -> 403, not found -> 404, write 0', async () => {
    const ep = { url: 'https://ex.com', events: ['shipment.created'], status: 'DISABLED', disabled_reason: 'MANUAL', failing_since: '2026-10-01' };
    const dbTrial = makeMockDb({ companyData: { subscriptionStatus: 'EXPIRED' }, configData: { endpoints: { [validId]: ep } } });
    mocks.getAdminDb.mockReturnValue(dbTrial);
    const rTrial = await PATCH(req('PATCH', validId, { status: 'ACTIVE' }), { params: Promise.resolve({ id: validId }) });
    expect(rTrial.status).toBe(403); expect((await rTrial.json()).error).toBe('PLAN_REQUIRED');
    expect(dbTrial.writeCount).toBe(0);

    const db404 = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, configData: { endpoints: {} } });
    mocks.getAdminDb.mockReturnValue(db404);
    const r404 = await PATCH(req('PATCH', validId, { status: 'ACTIVE' }), { params: Promise.resolve({ id: validId }) });
    expect(r404.status).toBe(404);
    expect(db404.writeCount).toBe(0);
  });

  it('PATCH ACTIVE success: resets failing_since & disabled_reason to null, 200', async () => {
    const ep = { url: 'https://ex.com', events: ['shipment.created'], status: 'DISABLED', disabled_reason: 'MANUAL', failing_since: '2026-10-01' };
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, configData: { endpoints: { [validId]: ep } } });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await PATCH(req('PATCH', validId, { status: 'ACTIVE' }), { params: Promise.resolve({ id: validId }) });
    expect(res.status).toBe(200);
    expect(db.writeCount).toBe(1);
    expect(db.updates[0][`endpoints.${validId}.status`]).toBe('ACTIVE');
    expect(db.updates[0][`endpoints.${validId}.failing_since`]).toBeNull();
    expect(db.updates[0][`endpoints.${validId}.disabled_reason`]).toBeNull();
  });

  it('DELETE: non-rep 403, origin disallowed 403, invalid id 400, not found 404 -> write 0', async () => {
    const db = makeMockDb({ configData: { endpoints: {} } });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { company_code: 'CO1', role: 'staff', rank: '사원' } });
    expect((await DELETE(req('DELETE', validId), { params: Promise.resolve({ id: validId }) })).status).toBe(403);

    mocks.isAllowedOrigin.mockReturnValueOnce(false);
    expect((await DELETE(req('DELETE', validId), { params: Promise.resolve({ id: validId }) })).status).toBe(403);

    expect((await DELETE(req('DELETE', 'invalid-id'), { params: Promise.resolve({ id: 'invalid-id' }) })).status).toBe(400);

    expect((await DELETE(req('DELETE', validId), { params: Promise.resolve({ id: validId }) })).status).toBe(404);
    expect(db.writeCount).toBe(0);
  });

  it('DELETE success: 200, FieldValue.delete dot-path update 1회', async () => {
    const ep = { url: 'https://ex.com', events: ['shipment.created'], status: 'ACTIVE' };
    const db = makeMockDb({ configData: { endpoints: { [validId]: ep } } });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await DELETE(req('DELETE', validId), { params: Promise.resolve({ id: validId }) });
    expect(res.status).toBe(200);
    expect(db.writeCount).toBe(1);
    expect(db.updates[0][`endpoints.${validId}`]).toBeDefined();
    expect(mocks.logWORMEvent).toHaveBeenCalledWith(expect.objectContaining({ actionType: 'DELETE', targetId: validId }));
  });
});
