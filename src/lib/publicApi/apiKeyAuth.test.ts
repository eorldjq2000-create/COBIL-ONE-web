import { describe, it, expect, vi, beforeEach } from 'vitest';
import { verifyApiKey, scheduleApiKeyUsage, type ApiKeyContext } from './apiKeyAuth';
import { generateApiKey } from './apiKeyToken';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';
import { checkRateLimit } from '@/lib/rateLimit';
import { toKstDateString } from '@/lib/kst';

vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn() }));

function makeDb(opts: { keyDoc?: any; companyDoc?: any }) {
  let keyUpdates: any[] = [];
  return {
    collection: (col: string) => ({
      doc: () => ({
        get: async () => {
          if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { public_api: true } }) };
          if (col === 'system_config') return { exists: true, data: () => ({ public_api_daily_requests: 300, public_api_daily_reads: 3000 }) };
          if (col === 'PublicApiKeys') return { exists: opts.keyDoc !== undefined, data: () => opts.keyDoc };
          if (col === 'Companies') return { exists: opts.companyDoc !== undefined, data: () => opts.companyDoc };
          return { exists: false, data: () => null };
        },
        update: async (payload: any) => { keyUpdates.push(payload); },
      }),
    }),
    get keyUpdates() { return keyUpdates; },
  };
}

describe('apiKeyAuth - Success and usage tracking', () => {
  const baseNow = new Date('2026-10-08T12:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();
    resetIntegrationPolicyCache();
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true, limit: 120, remaining: 119, reset: baseNow.getTime() + 60000 });
  });

  it('successful verification returns valid ctx with matched module and limits', async () => {
    const key = generateApiKey();
    const db = makeDb({
      keyDoc: {
        name: 'Production Key',
        key_hash: key.hash,
        company_code: 'COMP_01',
        revoked: false,
        scopes: ['read:items'],
        usage: { day: '2026-10-08', requests: 5, reads: 50 },
      },
      companyDoc: {
        subscriptionStatus: 'ACTIVE',
        activeModules: { core: { status: 'ACTIVE' } },
      },
    });

    const req = new Request('http://localhost/api/v1/items', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const res = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ctx.keyId).toBe(key.keyId);
      expect(res.ctx.keyName).toBe('Production Key');
      expect(res.ctx.company_code).toBe('COMP_01');
      expect(res.ctx.scopes).toEqual(['read:items']);
      expect(res.ctx.module).toBe('core');
      expect(res.ctx.usageToday).toBe(5);
      expect(res.ctx.isNewDay).toBe(false);
    }
  });

  it('yesterday maxed usage resets on new day -> passes and sets isNewDay true', async () => {
    const key = generateApiKey();
    const db = makeDb({
      keyDoc: {
        name: 'Prod Key',
        key_hash: key.hash,
        company_code: 'COMP_01',
        revoked: false,
        scopes: ['read:items'],
        usage: { day: '2026-10-07', requests: 300, reads: 3000 },
      },
      companyDoc: {
        subscriptionStatus: 'ACTIVE',
        activeModules: { core: { status: 'ACTIVE' } },
      },
    });

    const req = new Request('http://localhost/api/v1/items', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const res = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ctx.usageToday).toBe(0);
      expect(res.ctx.isNewDay).toBe(true);
    }
  });

  it('company custom limit override 1000 is applied via resolveApiKeyLimits', async () => {
    const key = generateApiKey();
    const db = makeDb({
      keyDoc: {
        key_hash: key.hash,
        company_code: 'COMP_01',
        revoked: false,
        scopes: ['read:items'],
        usage: { day: '2026-10-08', requests: 500, reads: 1000 },
      },
      companyDoc: {
        subscriptionStatus: 'ACTIVE',
        activeModules: { core: { status: 'ACTIVE' } },
        public_api_limits: { daily_requests: 1000 },
      },
    });

    const req = new Request('http://localhost/api/v1/items', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const res = await verifyApiKey(req, 'items', { db, now: baseNow });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ctx.limits.public_api_daily_requests).toBe(1000);
      expect(res.ctx.usageToday).toBe(500);
    }
  });

  it('finance module verified for journal-entries when subscribed', async () => {
    const key = generateApiKey();
    const db = makeDb({
      keyDoc: {
        key_hash: key.hash,
        company_code: 'COMP_01',
        revoked: false,
        scopes: ['read:journal-entries'],
      },
      companyDoc: {
        subscriptionStatus: 'ACTIVE',
        activeModules: { finance: { status: 'ACTIVE' } },
      },
    });

    const req = new Request('http://localhost/api/v1/journal-entries', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const res = await verifyApiKey(req, 'journal-entries', { db, now: baseNow });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ctx.module).toBe('finance');
    }
  });

  it('scheduleApiKeyUsage increments on same day', async () => {
    const db = makeDb({});
    const ctx: ApiKeyContext = {
      keyId: 'key_123',
      keyName: 'Test',
      company_code: 'C1',
      scopes: ['read:items'],
      module: 'core',
      limits: { public_api_daily_requests: 300 } as any,
      usageToday: 10,
      ip: '127.0.0.1',
      isNewDay: false,
    };

    await scheduleApiKeyUsage(ctx, 15, { db, now: baseNow });
    expect(db.keyUpdates.length).toBe(1);
    const update = db.keyUpdates[0];
    expect(update['usage.requests']).toBeDefined();
    expect(update['usage.reads']).toBeDefined();
    expect(update.last_used_at).toBeDefined();
  });

  it('scheduleApiKeyUsage sets usage to 1 on date change', async () => {
    const db = makeDb({});
    const ctx: ApiKeyContext = {
      keyId: 'key_123',
      keyName: 'Test',
      company_code: 'C1',
      scopes: ['read:items'],
      module: 'core',
      limits: { public_api_daily_requests: 300 } as any,
      usageToday: 0,
      ip: '127.0.0.1',
      isNewDay: true,
    };

    await scheduleApiKeyUsage(ctx, 20, { db, now: baseNow });
    expect(db.keyUpdates.length).toBe(1);
    const update = db.keyUpdates[0];
    expect(update['usage.day']).toBe(toKstDateString(baseNow));
    expect(update['usage.requests']).toBe(1);
    expect(update['usage.reads']).toBe(20);
    expect(update.last_used_at).toBeDefined();
  });
});
