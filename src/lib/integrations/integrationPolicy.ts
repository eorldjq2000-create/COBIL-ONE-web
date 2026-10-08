import { toEpochMs } from '@/lib/subscription/trialRule';

export interface IntegrationLimits {
  public_api_max_keys: number;
  public_api_daily_requests: number;
  public_api_daily_reads: number;
  public_api_per_minute: number;
  public_api_max_key_days: number;
  webhook_max_endpoints: number;
}

export const INTEGRATION_DEFAULTS: IntegrationLimits = {
  public_api_max_keys: 2,
  public_api_daily_requests: 300,
  public_api_daily_reads: 3000,
  public_api_per_minute: 60,
  public_api_max_key_days: 365,
  webhook_max_endpoints: 3,
};

export const INTEGRATION_LIMIT_RANGES = {
  public_api_max_keys: { min: 1, max: 10 },
  public_api_daily_requests: { min: 50, max: 100_000 },
  public_api_daily_reads: { min: 500, max: 1_000_000 },
  public_api_per_minute: { min: 10, max: 600 },
  public_api_max_key_days: { min: 30, max: 730 },
  webhook_max_endpoints: { min: 1, max: 10 },
} as const;

export type IntegrationKey = 'public_api' | 'customer_webhook';

let cachedLimits: IntegrationLimits | null = null;
let limitsCachedAt = 0;
let cachedKillSwitches: Record<string, unknown> | null = null;
let killSwitchesCachedAt = 0;

export function resetIntegrationPolicyCache(): void {
  cachedLimits = null;
  limitsCachedAt = 0;
  cachedKillSwitches = null;
  killSwitchesCachedAt = 0;
}

function parseIntegrationLimits(data: any): IntegrationLimits {
  const result: IntegrationLimits = { ...INTEGRATION_DEFAULTS };
  if (!data || typeof data !== 'object') return result;

  for (const key of Object.keys(INTEGRATION_LIMIT_RANGES) as Array<keyof IntegrationLimits>) {
    const val = data[key];
    if (typeof val === 'number' && Number.isInteger(val)) {
      const { min, max } = INTEGRATION_LIMIT_RANGES[key];
      result[key] = Math.max(min, Math.min(max, val));
    }
  }
  return result;
}

async function getDocSnap(dbInstance: any, path: string): Promise<any> {
  if (typeof dbInstance.doc === 'function') return await dbInstance.doc(path).get();
  const [col, docId] = path.split('/');
  return await dbInstance.collection(col).doc(docId).get();
}

export async function getIntegrationLimits(db?: any): Promise<IntegrationLimits> {
  const now = Date.now();
  if (cachedLimits && now - limitsCachedAt < 60_000) return cachedLimits;

  let dbInstance = db;
  if (!dbInstance) {
    try {
      const { adminDb } = await import('@/lib/firebaseAdmin');
      dbInstance = adminDb;
    } catch {
      return { ...INTEGRATION_DEFAULTS };
    }
  }
  if (!dbInstance) return { ...INTEGRATION_DEFAULTS };

  try {
    const snap = await getDocSnap(dbInstance, 'system_config/global_apis');
    const data = snap && snap.exists ? (typeof snap.data === 'function' ? snap.data() : snap.data) : null;
    const parsed = parseIntegrationLimits(data);
    cachedLimits = parsed;
    limitsCachedAt = now;
    return parsed;
  } catch {
    return { ...INTEGRATION_DEFAULTS };
  }
}

export async function isIntegrationEnabled(key: IntegrationKey, db?: any): Promise<boolean> {
  const now = Date.now();
  if (cachedKillSwitches !== null && now - killSwitchesCachedAt < 60_000) {
    return cachedKillSwitches[key] === true;
  }

  let dbInstance = db;
  if (!dbInstance) {
    try {
      const { adminDb } = await import('@/lib/firebaseAdmin');
      dbInstance = adminDb;
    } catch {
      return false;
    }
  }
  if (!dbInstance) return false;

  try {
    const snap = await getDocSnap(dbInstance, 'System_Config/MasterAPIs');
    const data = snap && snap.exists ? (typeof snap.data === 'function' ? snap.data() : snap.data) : null;
    const ks = (data && typeof data === 'object' && data.kill_switches && typeof data.kill_switches === 'object')
      ? (data.kill_switches as Record<string, unknown>)
      : {};
    cachedKillSwitches = ks;
    killSwitchesCachedAt = now;
    return ks[key] === true;
  } catch {
    return false;
  }
}

export function isPaidPlan(company: any, nowMs?: any): boolean {
  if (!company || typeof company !== 'object') return false;

  const status = typeof company.status === 'string' ? company.status.toUpperCase() : '';
  if (status === 'DELETED' || status === 'PURGED') return false;

  const subStatus = company.subscriptionStatus ?? company.subscription_status;
  const rawEnd = company.subscription_end_date ?? company.subscriptionEndDate;
  const endMs = toEpochMs(rawEnd);
  const currentMs = toEpochMs(nowMs) ?? Date.now();

  if (subStatus === 'ACTIVE') {
    return endMs === null ? true : endMs > currentMs;
  }
  if (subStatus === 'CANCELED') {
    return endMs === null ? false : endMs > currentMs;
  }
  return false;
}

export function resolveApiKeyLimits(
  limits: IntegrationLimits,
  company?: { public_api_limits?: Record<string, unknown> } | null
): IntegrationLimits {
  const custom = company?.public_api_limits;
  if (!custom || typeof custom !== 'object') return { ...limits };

  const resolved = { ...limits };
  const reqVal = custom.daily_requests ?? custom.public_api_daily_requests;
  if (typeof reqVal === 'number' && Number.isInteger(reqVal)) {
    const { min, max } = INTEGRATION_LIMIT_RANGES.public_api_daily_requests;
    resolved.public_api_daily_requests = Math.max(min, Math.min(max, reqVal));
  }

  const readVal = custom.daily_reads ?? custom.public_api_daily_reads;
  if (typeof readVal === 'number' && Number.isInteger(readVal)) {
    const { min, max } = INTEGRATION_LIMIT_RANGES.public_api_daily_reads;
    resolved.public_api_daily_reads = Math.max(min, Math.min(max, readVal));
  }
  return resolved;
}
