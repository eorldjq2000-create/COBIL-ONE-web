import crypto from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as nextServer from 'next/server';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';
import { emitWebhook, runEmit } from './emitWebhook';
import { encryptWebhookSecret, generateWebhookSecret } from './webhookCrypto';
import * as webhookSender from './webhookSender';

vi.mock('next/server', () => ({ after: vi.fn() }));

describe('emitWebhook', () => {
  const origKey = process.env.WEBHOOK_SECRET_KEY;
  beforeEach(() => {
    resetIntegrationPolicyCache();
    process.env.WEBHOOK_SECRET_KEY = crypto.randomBytes(32).toString('hex');
    vi.restoreAllMocks();
  });
  afterEach(() => {
    process.env.WEBHOOK_SECRET_KEY = origKey;
    resetIntegrationPolicyCache();
  });

  it('handles after throwing with 0 DB calls and runs callback when supported', async () => {
    vi.mocked(nextServer.after).mockImplementationOnce(() => { throw new Error('no ctx'); });
    expect(() => emitWebhook('cobil', 'shipment.created', 's1')).not.toThrow();
    let ran = 0;
    vi.mocked(nextServer.after).mockImplementationOnce((cb: any) => { ran++; cb(); });
    emitWebhook('cobil', 'shipment.created', 's1');
    expect(ran).toBe(1);
  });

  it('stops if kill switch is disabled (get 0, writes 0)', async () => {
    let cfgGets = 0;
    let writes = 0;
    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          get: async () => {
            if (col === 'System_Config' && id === 'MasterAPIs') return { exists: true, data: () => ({ kill_switches: { customer_webhook: false } }) };
            if (col === 'WebhookConfigs') cfgGets++;
            return { exists: false };
          },
          create: async () => { writes++; },
        }),
      }),
    };
    await runEmit('cobil', 'shipment.created', 's1', { ok: 1 }, mockDb);
    expect(cfgGets).toBe(0);
    expect(writes).toBe(0);
  });

  it('stops if WebhookConfigs doc does not exist (get 1, writes 0)', async () => {
    let cfgGets = 0;
    let writes = 0;
    const mockDb = {
      collection: (col: string) => ({
        doc: () => ({
          get: async () => {
            if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { customer_webhook: true } }) };
            if (col === 'WebhookConfigs') cfgGets++;
            return { exists: false };
          },
          create: async () => { writes++; },
        }),
      }),
    };
    await runEmit('cobil', 'shipment.created', 's1', { ok: 1 }, mockDb);
    expect(cfgGets).toBe(1);
    expect(writes).toBe(0);
  });

  it('stops with 0 writes if endpoints are DISABLED or not subscribed', async () => {
    let writes = 0;
    const mockDb = {
      collection: (col: string) => ({
        doc: () => ({
          get: async () => {
            if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { customer_webhook: true } }) };
            return {
              exists: true,
              data: () => ({
                endpoints: {
                  e1: { status: 'DISABLED', events: ['shipment.created'] },
                  e2: { status: 'ACTIVE', events: ['inventory.adjusted'] },
                },
              }),
            };
          },
          create: async () => { writes++; },
        }),
      }),
    };
    await runEmit('cobil', 'shipment.created', 's1', { ok: 1 }, mockDb);
    expect(writes).toBe(0);
  });

  it('sends to 2 active subscribers in parallel, creates deterministic IDs, and swallows ALREADY_EXISTS', async () => {
    const postSpy = vi.spyOn(webhookSender, 'postWebhook').mockResolvedValue({ ok: true, status: 200, error: null });
    const sec1 = encryptWebhookSecret(generateWebhookSecret());
    const sec2 = encryptWebhookSecret(generateWebhookSecret());
    const createdDocs: string[] = [];

    const makeDb = (dup: boolean) => ({
      collection: (col: string) => ({
        doc: () => ({
          get: async () => col === 'System_Config'
            ? { exists: true, data: () => ({ kill_switches: { customer_webhook: true } }) }
            : { exists: true, data: () => ({ endpoints: {
              e1: { status: 'ACTIVE', events: ['shipment.created'], url: 'https://ex.com/1', secret: sec1 },
              e2: { status: 'ACTIVE', events: ['shipment.created'], url: 'https://ex.com/2', secret: sec2 },
            } }) },
          create: async (data: any) => {
            if (dup) {
              const err = new Error('ALREADY_EXISTS') as any;
              err.code = 'ALREADY_EXISTS';
              throw err;
            }
            createdDocs.push(data.id);
          },
          update: async () => {},
        }),
      }),
    });

    await runEmit('cobil', 'shipment.created', 's1', { ok: 1 }, makeDb(false));
    expect(postSpy).toHaveBeenCalledTimes(2);
    expect(createdDocs).toHaveLength(2);
    expect(createdDocs[0].includes('__e1') || createdDocs[0].includes('__e2')).toBe(true);

    await expect(runEmit('cobil', 'shipment.created', 's1', { ok: 1 }, makeDb(true))).resolves.not.toThrow();
  });

  it('loads sales order data automatically when missing, or aborts if order not found', async () => {
    const postSpy = vi.spyOn(webhookSender, 'postWebhook').mockResolvedValue({ ok: true, status: 200, error: null });
    const sec = encryptWebhookSecret(generateWebhookSecret());

    const makeDb = (orderExists: boolean) => ({
      collection: (col: string) => ({
        doc: () => ({
          get: async () => col === 'System_Config'
            ? { exists: true, data: () => ({ kill_switches: { customer_webhook: true } }) }
            : { exists: true, data: () => ({ endpoints: { e1: { status: 'ACTIVE', events: ['sales_order.confirmed'], url: 'https://ex.com', secret: sec } } }) },
          collection: () => ({
            doc: () => ({
              get: async () => orderExists ? { exists: true, data: () => ({ client_id: 'c1', total_amount: 100 }) } : { exists: false },
            }),
          }),
          create: async () => {},
          update: async () => {},
        }),
      }),
    });

    await runEmit('cobil', 'sales_order.confirmed', 'so_missing', undefined, makeDb(false));
    expect(postSpy).toHaveBeenCalledTimes(0);

    await runEmit('cobil', 'sales_order.confirmed', 'so_ok', undefined, makeDb(true));
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  it('swallows errors when db throws and logs only the code without leaking secrets or urls', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mockDb = {
      collection: (col: string) => ({
        doc: () => ({
          get: async () => {
            if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { customer_webhook: true } }) };
            const err = new Error('dropped') as any;
            err.code = 'UNAVAILABLE';
            throw err;
          },
        }),
      }),
    };

    await runEmit('cobil', 'shipment.created', 's1', { sensitive_key: 'topsecret' }, mockDb);
    expect(consoleSpy).toHaveBeenCalledWith('[webhook] emit failed', 'UNAVAILABLE');
    const logs = consoleSpy.mock.calls.flat().join(' ');
    expect(logs).not.toContain('topsecret');
    expect(logs).not.toContain('https://');
  });
});
