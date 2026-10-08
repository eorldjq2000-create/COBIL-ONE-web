import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { encryptWebhookSecret } from './webhookCrypto';
import { validateDeliveryId, testWebhookEndpoint, resendSingleDelivery, resendFailedBatch } from './webhookResend';

const mocks = vi.hoisted(() => ({
  isIntegrationEnabled: vi.fn(), postWebhook: vi.fn(), deliverToEndpoint: vi.fn(), markEndpointHealth: vi.fn(),
}));

vi.mock('@/lib/integrations/integrationPolicy', () => ({ isIntegrationEnabled: mocks.isIntegrationEnabled }));
vi.mock('./webhookSender', () => ({ postWebhook: mocks.postWebhook }));
vi.mock('./webhookDelivery', () => ({ deliverToEndpoint: mocks.deliverToEndpoint, markEndpointHealth: mocks.markEndpointHealth }));

function makeDb(opts: { config?: any; deliveries?: Record<string, any>; queryDeliveries?: any[] }) {
  let writeCount = 0;
  const updates: any[] = [];
  return {
    collection: (col: string) => ({
      doc: () => ({
        get: async () => ({ exists: Boolean(opts.config), data: () => opts.config }),
        collection: () => ({
          doc: (subId: string) => ({
            get: async () => {
              const d = opts.deliveries?.[subId];
              return { exists: Boolean(d), data: () => d, ref: { update: async (u: any) => { writeCount++; updates.push(u); } } };
            },
          }),
          where: () => ({
            get: async () => ({ docs: (opts.queryDeliveries || []).map((q) => ({ id: q.id, data: () => q.data, ref: { update: async (u: any) => { writeCount++; updates.push(u); } } })) }),
          }),
        }),
      }),
    }),
    get writeCount() { return writeCount; },
    get updates() { return updates; },
  };
}

describe('webhookResend core', () => {
  const origKey = process.env.WEBHOOK_SECRET_KEY;
  const dynamicKey = Buffer.alloc(32, 0x62).toString('hex');
  const dynamicSecret = Buffer.alloc(32, 0x63).toString('hex');
  const validEvt = `evt_${Buffer.alloc(16, 0x31).toString('hex')}__ep${Buffer.alloc(6, 0x32).toString('hex')}`;

  beforeEach(() => {
    process.env.WEBHOOK_SECRET_KEY = dynamicKey;
    vi.clearAllMocks();
    mocks.isIntegrationEnabled.mockResolvedValue(true);
  });
  afterEach(() => { process.env.WEBHOOK_SECRET_KEY = origKey; });

  it('validateDeliveryId checks format strictly', () => {
    expect(validateDeliveryId(validEvt)).toBe(true);
    expect(validateDeliveryId('invalid')).toBe(false);
  });

  it('testWebhookEndpoint: 200, 500, SSRF and switch off with 0 writes', async () => {
    const enc = encryptWebhookSecret(dynamicSecret);
    const db = makeDb({ config: { endpoints: { ep111111111111: { url: 'https://example.com', secret_enc: enc, status: 'ACTIVE' } } } });

    mocks.postWebhook.mockResolvedValueOnce({ ok: true, status: 200, error: null });
    const res200 = await testWebhookEndpoint(db, { company_code: 'c1', epId: 'ep111111111111' });
    expect(res200).toEqual({ ok: true, status: 200, status_code: 200, error: null });
    expect(db.writeCount).toBe(0);

    mocks.postWebhook.mockResolvedValueOnce({ ok: false, status: 500, error: 'HTTP_500' });
    const res500 = await testWebhookEndpoint(db, { company_code: 'c1', epId: 'ep111111111111' });
    expect(res500.ok).toBe(false);
    expect(res500.status_code).toBe(500);
    expect(db.writeCount).toBe(0);

    mocks.postWebhook.mockResolvedValueOnce({ ok: false, status: null, error: 'SSRF_BLOCKED' });
    const resSsrf = await testWebhookEndpoint(db, { company_code: 'c1', epId: 'ep111111111111' });
    expect(resSsrf.error).toBe('SSRF_BLOCKED');
    expect(db.writeCount).toBe(0);

    mocks.isIntegrationEnabled.mockResolvedValueOnce(false);
    const resKill = await testWebhookEndpoint(db, { company_code: 'c1', epId: 'ep111111111111' });
    expect(resKill.status).toBe(503);
    expect(db.writeCount).toBe(0);
  });

  it('resendSingleDelivery: handles success, retry and dead with health update', async () => {
    const enc = encryptWebhookSecret(dynamicSecret);
    const epId = 'ep111111111111';
    const db = makeDb({
      config: { endpoints: { [epId]: { url: 'https://example.com', secret_enc: enc, status: 'ACTIVE' } } },
      deliveries: { [validEvt]: { endpoint_id: epId, company_code: 'c1', attempts: 1, type: 'order', body: '{}' } },
    });

    mocks.deliverToEndpoint.mockResolvedValueOnce({ ok: true, status: 200, state: 'DELIVERED', attempts: 2 });
    const resOk = await resendSingleDelivery(db, { company_code: 'c1', deliveryId: validEvt });
    expect(resOk.ok).toBe(true);
    expect(resOk.delivery?.status).toBe('DELIVERED');
    expect(db.updates[0].status).toBe('DELIVERED');
    expect(mocks.markEndpointHealth).toHaveBeenCalledWith(db, 'c1', epId, expect.anything(), true);

    mocks.deliverToEndpoint.mockResolvedValueOnce({ ok: false, status: 500, state: 'RETRY', attempts: 2, error: 'HTTP_500' });
    const resRetry = await resendSingleDelivery(db, { company_code: 'c1', deliveryId: validEvt });
    expect(resRetry.ok).toBe(false);
    expect(resRetry.delivery?.status).toBe('RETRY');

    mocks.deliverToEndpoint.mockResolvedValueOnce({ ok: false, status: 500, state: 'DEAD', attempts: 4, error: 'HTTP_500' });
    const resDead = await resendSingleDelivery(db, { company_code: 'c1', deliveryId: validEvt });
    expect(resDead.delivery?.status).toBe('DEAD');
  });

  it('resendSingleDelivery: 0 writes on foreign company or disabled endpoint', async () => {
    const epId = 'ep111111111111';
    const db = makeDb({
      config: { endpoints: { [epId]: { url: 'https://example.com', status: 'DISABLED' } } },
      deliveries: { [validEvt]: { endpoint_id: epId, company_code: 'other_c', attempts: 1 } },
    });
    const resOther = await resendSingleDelivery(db, { company_code: 'c1', deliveryId: validEvt });
    expect(resOther.status).toBe(404);
    expect(db.writeCount).toBe(0);

    const db2 = makeDb({
      config: { endpoints: { [epId]: { url: 'https://example.com', status: 'DISABLED' } } },
      deliveries: { [validEvt]: { endpoint_id: epId, company_code: 'c1', attempts: 1 } },
    });
    const resDisabled = await resendSingleDelivery(db2, { company_code: 'c1', deliveryId: validEvt });
    expect(resDisabled.status).toBe(409);
    expect(db2.writeCount).toBe(0);
  });

  it('resendFailedBatch: stops on first failure, ignores other endpoints, max 20', async () => {
    const enc = encryptWebhookSecret(dynamicSecret);
    const targetEp = 'ep111111111111';
    const otherEp = 'ep222222222222';
    const list: any[] = [];
    for (let i = 0; i < 25; i++) list.push({ id: `d_${i}`, data: { endpoint_id: targetEp, created_at: i * 1000, body: '{}' } });
    list.push({ id: 'd_other', data: { endpoint_id: otherEp, created_at: 999999, body: '{}' } });

    const db = makeDb({
      config: { endpoints: { [targetEp]: { url: 'https://example.com', secret_enc: enc, status: 'ACTIVE' } } },
      queryDeliveries: list,
    });

    mocks.deliverToEndpoint
      .mockResolvedValueOnce({ ok: true, status: 200, state: 'DELIVERED', attempts: 2 })
      .mockResolvedValueOnce({ ok: false, status: 500, state: 'DEAD', attempts: 4, error: 'HTTP_500' });

    const res = await resendFailedBatch(db, { company_code: 'c1', epId: targetEp });
    expect(res).toEqual({ ok: true, status: 200, sent: 2, delivered: 1, failed: 1, skipped: 18 });
  });
});
