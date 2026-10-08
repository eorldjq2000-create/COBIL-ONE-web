import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  INTEGRATION_DEFAULTS,
  getIntegrationLimits,
  isIntegrationEnabled,
  isPaidPlan,
  resolveApiKeyLimits,
  resetIntegrationPolicyCache,
} from './integrationPolicy';

function createMockDb(getData: any, throws = false) {
  const writes = { set: vi.fn(), update: vi.fn(), add: vi.fn(), delete: vi.fn(), create: vi.fn() };
  const getFn = throws
    ? vi.fn().mockRejectedValue(new Error('DB_FAIL'))
    : vi.fn().mockResolvedValue({ exists: getData !== null, data: () => getData });
  const docRef = { get: getFn, ...writes };
  return {
    doc: vi.fn().mockReturnValue(docRef),
    collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(docRef), ...writes }),
    ...writes,
    getWriteCount: () => Object.values(writes).reduce((sum, fn) => sum + fn.mock.calls.length, 0),
  };
}

describe('integrationPolicy', () => {
  beforeEach(() => {
    resetIntegrationPolicyCache();
    vi.useRealTimers();
  });
  afterEach(() => {
    resetIntegrationPolicyCache();
    vi.useRealTimers();
  });

  describe('getIntegrationLimits', () => {
    it.each([
      ['3000', INTEGRATION_DEFAULTS.public_api_daily_reads],
      [2.5, INTEGRATION_DEFAULTS.public_api_daily_reads],
      [-1, 500],
      [0, 500],
      [1_000_000_000, 1_000_000],
      [undefined, 3000],
    ])('handles daily_reads %s -> %s', async (val, expected) => {
      const data = val !== undefined ? { public_api_daily_reads: val } : {};
      const db = createMockDb(data);
      const res = await getIntegrationLimits(db);
      expect(res.public_api_daily_reads).toBe(expected);
      expect(db.getWriteCount()).toBe(0);
    });

    it('caches limits for 60s and refreshes after 61s', async () => {
      vi.useFakeTimers();
      const db = createMockDb({ public_api_daily_reads: 4000 });
      const first = await getIntegrationLimits(db);
      expect(first.public_api_daily_reads).toBe(4000);
      expect(db.doc().get).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(59_000);
      await getIntegrationLimits(db);
      expect(db.doc().get).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(2_000);
      await getIntegrationLimits(db);
      expect(db.doc().get).toHaveBeenCalledTimes(2);
    });

    it('returns defaults and does not cache on read error', async () => {
      const failDb = createMockDb(null, true);
      const res = await getIntegrationLimits(failDb);
      expect(res).toEqual(INTEGRATION_DEFAULTS);
      expect(failDb.getWriteCount()).toBe(0);

      const okDb = createMockDb({ public_api_daily_reads: 8000 });
      const retry = await getIntegrationLimits(okDb);
      expect(retry.public_api_daily_reads).toBe(8000);
    });
  });

  describe('isIntegrationEnabled', () => {
    it.each([
      [null, false],
      [{}, false],
      [{ kill_switches: {} }, false],
      [{ kill_switches: { public_api: 'true' } }, false],
      [{ kill_switches: { public_api: false } }, false],
      [{ kill_switches: { public_api: true } }, true],
    ])('checks kill switch config %j -> %s', async (data, expected) => {
      const db = createMockDb(data);
      const enabled = await isIntegrationEnabled('public_api', db);
      expect(enabled).toBe(expected);
      expect(db.getWriteCount()).toBe(0);
    });

    it('returns false and does not cache on throw', async () => {
      const failDb = createMockDb(null, true);
      expect(await isIntegrationEnabled('public_api', failDb)).toBe(false);
      expect(failDb.getWriteCount()).toBe(0);

      const okDb = createMockDb({ kill_switches: { public_api: true } });
      expect(await isIntegrationEnabled('public_api', okDb)).toBe(true);
    });
  });

  describe('isPaidPlan', () => {
    const now = 1_700_000_000_000;
    it('handles ACTIVE without expiry -> true', () => {
      expect(isPaidPlan({ subscriptionStatus: 'ACTIVE' }, now)).toBe(true);
    });
    it('handles ACTIVE with past expiry -> false, equal now -> false', () => {
      expect(isPaidPlan({ subscriptionStatus: 'ACTIVE', subscription_end_date: now - 1000 }, now)).toBe(false);
      expect(isPaidPlan({ subscriptionStatus: 'ACTIVE', subscription_end_date: now }, now)).toBe(false);
    });
    it('handles CANCELED with future expiry -> true, without expiry -> false', () => {
      expect(isPaidPlan({ subscriptionStatus: 'CANCELED', subscription_end_date: now + 5000 }, now)).toBe(true);
      expect(isPaidPlan({ subscriptionStatus: 'CANCELED' }, now)).toBe(false);
      expect(isPaidPlan({ subscriptionStatus: 'CANCELED', subscription_end_date: now - 1000 }, now)).toBe(false);
    });
    it('handles non-paid states (TRIAL, FREE, EXPIRED, undefined)', () => {
      expect(isPaidPlan({ subscriptionStatus: 'TRIAL', trial_ends_at: now + 9999 }, now)).toBe(false);
      expect(isPaidPlan({ subscriptionStatus: 'FREE' }, now)).toBe(false);
      expect(isPaidPlan({ subscriptionStatus: 'EXPIRED' }, now)).toBe(false);
      expect(isPaidPlan({}, now)).toBe(false);
    });
    it('handles DELETED and PURGED statuses', () => {
      expect(isPaidPlan({ status: 'DELETED', subscriptionStatus: 'ACTIVE' }, now)).toBe(false);
      expect(isPaidPlan({ status: 'PURGED', subscriptionStatus: 'ACTIVE' }, now)).toBe(false);
    });
    it('recognizes subscriptionEndDate camelCase and date variations', () => {
      expect(isPaidPlan({ subscriptionStatus: 'ACTIVE', subscriptionEndDate: now + 10_000 }, now)).toBe(true);
      expect(isPaidPlan({ subscriptionStatus: 'ACTIVE', subscriptionEndDate: new Date(now + 10_000) }, now)).toBe(true);
      expect(isPaidPlan({ subscriptionStatus: 'ACTIVE', subscriptionEndDate: new Date(now + 10_000).toISOString() }, now)).toBe(true);
      expect(isPaidPlan({ subscriptionStatus: 'ACTIVE', subscriptionEndDate: { seconds: (now + 10_000) / 1000, nanoseconds: 0 } }, now)).toBe(true);
    });
  });

  describe('resolveApiKeyLimits', () => {
    it('overrides with integer in range', () => {
      const res = resolveApiKeyLimits(INTEGRATION_DEFAULTS, { public_api_limits: { daily_requests: 1000 } });
      expect(res.public_api_daily_requests).toBe(1000);
    });
    it('ignores non-integers and clamps negative to min', () => {
      const ignored = resolveApiKeyLimits(INTEGRATION_DEFAULTS, { public_api_limits: { daily_requests: 'x' } as any });
      expect(ignored.public_api_daily_requests).toBe(INTEGRATION_DEFAULTS.public_api_daily_requests);

      const clamped = resolveApiKeyLimits(INTEGRATION_DEFAULTS, { public_api_limits: { daily_requests: -50, daily_reads: -10 } });
      expect(clamped.public_api_daily_requests).toBe(50);
      expect(clamped.public_api_daily_reads).toBe(500);
    });
    it('clamps upper bound', () => {
      const clamped = resolveApiKeyLimits(INTEGRATION_DEFAULTS, { public_api_limits: { daily_reads: 2_000_000 } });
      expect(clamped.public_api_daily_reads).toBe(1_000_000);
    });
  });
});
