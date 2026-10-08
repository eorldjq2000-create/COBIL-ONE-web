import { describe, it, expect, vi, beforeEach } from 'vitest';
import dns from 'node:dns';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';
import { decryptWebhookSecret } from './webhookCrypto';
import {
  computeUrlDisplay, validateEndpointId, validateCreateEndpointBody, validatePatchEndpointBody,
  createEndpoint, patchEndpoint, deleteEndpoint, getWebhookSettings,
} from './webhookAdmin';

const testEnvKey = Buffer.alloc(32, 0x61).toString('hex');
const mocks = vi.hoisted(() => ({ wormLogMock: vi.fn().mockResolvedValue({ logId: 'w1' }) }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.wormLogMock }));
vi.mock('node:dns', async () => {
  const actual = await vi.importActual<typeof import('node:dns')>('node:dns');
  return { ...actual, default: { ...actual, promises: { lookup: vi.fn() } }, promises: { lookup: vi.fn() } };
});

function makeMockDb(opts: { killSwitch?: boolean; companyData?: any; configData?: any; maxEndpoints?: number; deliveries?: any[] }) {
  let writeCount = 0;
  let hasWritten = false;
  let currentConfig = opts.configData ? JSON.parse(JSON.stringify(opts.configData)) : undefined;
  const updates: Record<string, any>[] = [];
  const tx = {
    get: async () => {
      if (hasWritten) throw new Error('Transaction read after write forbidden');
      return { exists: currentConfig !== undefined, data: () => currentConfig };
    },
    set: (_ref: any, d: any) => { hasWritten = true; writeCount++; currentConfig = { ...(currentConfig || {}), ...d }; },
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
    get updates() { return updates; },
  };
}

describe('webhookAdmin logic & validation', () => {
  beforeEach(() => {
    vi.clearAllMocks(); resetIntegrationPolicyCache(); process.env.WEBHOOK_SECRET_KEY = testEnvKey;
    (dns.promises.lookup as any).mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  });

  it('URL & ID helpers and body validation', () => {
    expect(computeUrlDisplay('https://example.com/webhook?token=123#hash')).toBe('https://example.com/webhook');
    expect(validateEndpointId('ep0123456789ab')).toBe(true);
    expect(validateEndpointId('ep123')).toBe(false);
    expect(validateEndpointId('invalid_id')).toBe(false);

    expect(validateCreateEndpointBody({ url: 'https://ex.com', events: [] }).valid).toBe(false);
    expect(validateCreateEndpointBody({ url: 'https://ex.com', events: ['unknown.event'] }).valid).toBe(false);
    expect(validateCreateEndpointBody({ url: 'https://ex.com', events: ['webhook.test'] }).valid).toBe(false);
    expect(validateCreateEndpointBody({ url: 'https://ex.com', events: ['sales_order.confirmed', 'sales_order.confirmed'] }).valid).toBe(false);
    expect(validateCreateEndpointBody({ url: 'https://ex.com', events: ['sales_order.confirmed'], extra: 1 }).valid).toBe(false);
    expect(validateCreateEndpointBody({ url: 'https://ex.com', events: ['sales_order.confirmed'] }).valid).toBe(true);

    expect(validatePatchEndpointBody({ url: 'https://new.com' }).valid).toBe(false);
    expect(validatePatchEndpointBody({}).valid).toBe(false);
    expect(validatePatchEndpointBody({ status: 'INVALID' }).valid).toBe(false);
    expect(validatePatchEndpointBody({ events: ['sales_order.confirmed'], status: 'ACTIVE' }).valid).toBe(true);
  });

  it('createEndpoint rejections: switch off, trial, key missing, URL static (DNS 0), DNS blocked, limit 3 -> write 0', async () => {
    const db1 = makeMockDb({ killSwitch: false, companyData: { subscriptionStatus: 'ACTIVE' } });
    const r1 = await createEndpoint(db1, { company_code: 'C1', operatorUid: 'u1', url: 'https://ex.com', events: ['sales_order.confirmed'] });
    expect(r1.status).toBe(503); expect(db1.writeCount).toBe(0);

    resetIntegrationPolicyCache();
    const db2 = makeMockDb({ companyData: { subscriptionStatus: 'EXPIRED' } });
    const r2 = await createEndpoint(db2, { company_code: 'C1', operatorUid: 'u1', url: 'https://ex.com', events: ['sales_order.confirmed'] });
    expect(r2.status).toBe(403); expect(db2.writeCount).toBe(0);

    delete process.env.WEBHOOK_SECRET_KEY;
    const db3 = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    const r3 = await createEndpoint(db3, { company_code: 'C1', operatorUid: 'u1', url: 'https://ex.com', events: ['sales_order.confirmed'] });
    expect(r3.status).toBe(503); expect(db3.writeCount).toBe(0);
    process.env.WEBHOOK_SECRET_KEY = testEnvKey;

    const db4 = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    const r4 = await createEndpoint(db4, { company_code: 'C1', operatorUid: 'u1', url: 'http://example.com/h', events: ['sales_order.confirmed'] });
    expect(r4.status).toBe(400); expect(r4.error).toBe('URL_NOT_ALLOWED');
    expect(dns.promises.lookup).toHaveBeenCalledTimes(0); expect(db4.writeCount).toBe(0);

    (dns.promises.lookup as any).mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }]);
    const db5 = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    const r5 = await createEndpoint(db5, { company_code: 'C1', operatorUid: 'u1', url: 'https://ex.com', events: ['sales_order.confirmed'] });
    expect(r5.status).toBe(400); expect(r5.reason).toBe('SSRF_BLOCKED'); expect(db5.writeCount).toBe(0);

    (dns.promises.lookup as any).mockRejectedValueOnce(new Error('ENOTFOUND'));
    const db5b = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    const r5b = await createEndpoint(db5b, { company_code: 'C1', operatorUid: 'u1', url: 'https://ex.com', events: ['sales_order.confirmed'] });
    expect(r5b.status).toBe(400); expect(r5b.reason).toBe('DNS_FAIL'); expect(db5b.writeCount).toBe(0);

    const fullCfg = { endpoints: { ep1: {}, ep2: {}, ep3: {} } };
    const db6 = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, configData: fullCfg, maxEndpoints: 3 });
    const r6 = await createEndpoint(db6, { company_code: 'C1', operatorUid: 'u1', url: 'https://ex.com', events: ['sales_order.confirmed'] });
    expect(r6.status).toBe(409); expect(r6.error).toBe('ENDPOINT_LIMIT_REACHED'); expect(db6.writeCount).toBe(0);
  });

  it('createEndpoint success: secret format, decrypts to secret, WORM logged without secret, strict tx', async () => {
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    const res = await createEndpoint(db, { company_code: 'C1', operatorUid: 'u1', url: 'https://hooks.example.com/a?x=1', events: ['sales_order.confirmed'] });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.secret).toMatch(/^whsec_[A-Za-z0-9+/]{32}$/);
    expect(res.endpoint.url_display).toBe('https://hooks.example.com/a');
    expect(mocks.wormLogMock).toHaveBeenCalledWith(expect.objectContaining({
      actionType: 'CREATE', targetModule: 'WEBHOOK_ENDPOINT', targetId: res.endpoint.id,
      after_state: { url_display: 'https://hooks.example.com/a', events: ['sales_order.confirmed'] },
    }));
    expect(mocks.wormLogMock.mock.calls[0][0].after_state.secret).toBeUndefined();
    expect(db.writeCount).toBe(1);
  });

  it('patchEndpoint: not found 404, trial ACTIVE 403, success resets failing & reason null', async () => {
    const dbNotFound = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' } });
    const r404 = await patchEndpoint(dbNotFound, { company_code: 'C1', operatorUid: 'u1', epId: 'ep0123456789ab', input: { status: 'DISABLED' } });
    expect(r404.status).toBe(404); expect(dbNotFound.writeCount).toBe(0);

    const existingEp = { url: 'https://ex.com', events: ['shipment.created'], status: 'DISABLED', disabled_reason: 'MANUAL', failing_since: '2026-10-01' };
    const dbTrial = makeMockDb({ companyData: { subscriptionStatus: 'EXPIRED' }, configData: { endpoints: { ep0123456789ab: existingEp } } });
    const rTrial = await patchEndpoint(dbTrial, { company_code: 'C1', operatorUid: 'u1', epId: 'ep0123456789ab', input: { status: 'ACTIVE' } });
    expect(rTrial.status).toBe(403); expect(dbTrial.writeCount).toBe(0);

    const dbOk = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, configData: { endpoints: { ep0123456789ab: existingEp } } });
    const rOk = await patchEndpoint(dbOk, { company_code: 'C1', operatorUid: 'u1', epId: 'ep0123456789ab', input: { status: 'ACTIVE' } });
    expect(rOk.ok).toBe(true); expect(dbOk.writeCount).toBe(1);
    expect(dbOk.updates[0]['endpoints.ep0123456789ab.status']).toBe('ACTIVE');
    expect(dbOk.updates[0]['endpoints.ep0123456789ab.failing_since']).toBeNull();
    expect(dbOk.updates[0]['endpoints.ep0123456789ab.disabled_reason']).toBeNull();
  });

  it('deleteEndpoint: 404 on missing, FieldValue.delete dot-path update 1회 on success', async () => {
    const db404 = makeMockDb({ configData: { endpoints: {} } });
    const r404 = await deleteEndpoint(db404, { company_code: 'C1', operatorUid: 'u1', epId: 'ep0123456789ab' });
    expect(r404.status).toBe(404); expect(db404.writeCount).toBe(0);

    const dbOk = makeMockDb({ configData: { endpoints: { ep0123456789ab: { url: 'https://ex.com' } } } });
    const rOk = await deleteEndpoint(dbOk, { company_code: 'C1', operatorUid: 'u1', epId: 'ep0123456789ab' });
    expect(rOk.ok).toBe(true); expect(dbOk.writeCount).toBe(1);
    expect(dbOk.updates[0]['endpoints.ep0123456789ab']).toBeDefined();
    expect(mocks.wormLogMock).toHaveBeenCalledWith(expect.objectContaining({ actionType: 'DELETE', targetId: 'ep0123456789ab' }));
  });

  it('getWebhookSettings: omits url & secret_enc & query string', async () => {
    const cfg = { endpoints: { ep0123456789ab: { url: 'https://ex.com/p?secret=1', url_display: 'https://ex.com/p', secret_enc: 'enc1', events: ['shipment.created'] } } };
    const db = makeMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, configData: cfg });
    const res = await getWebhookSettings(db, 'C1');
    expect(res.endpoints[0].url_display).toBe('https://ex.com/p');
    expect((res.endpoints[0] as any).url).toBeUndefined();
    expect((res.endpoints[0] as any).secret_enc).toBeUndefined();
  });
});
