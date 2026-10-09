// ponytail: 인스턴스 단위 — 크론 건너뛰기용 최선 노력
import { checkRateLimit } from '@/lib/rateLimit';

export const PARCEL_LIMITS = {
  parcel_issue: {
    user: { limit: 20, windowSeconds: 600 },
    company: { limit: 200, windowSeconds: 3600 },
  },
  contract_save: {
    user: { limit: 20, windowSeconds: 3600 },
  },
  contract_verify: {
    user: { limit: 6, windowSeconds: 600 },
  },
  issue_resolve: {
    user: { limit: 30, windowSeconds: 600 },
  },
  tracking_refresh: {
    user: { limit: 30, windowSeconds: 600 },
    company: { limit: 300, windowSeconds: 3600 },
  },
  vendor_call: {
    company: { limit: 1000, windowSeconds: 86400 },
  },
} as const;

export type ParcelRequestKind =
  | 'parcel_issue'
  | 'contract_save'
  | 'contract_verify'
  | 'issue_resolve'
  | 'tracking_refresh';

export type ParcelRateLimitResult =
  | { ok: true }
  | { ok: false; code: 'RATE_LIMITED'; retryAfterSec: number };

export async function checkParcelRequestLimit(
  kind: ParcelRequestKind,
  target: { cc: string; uid: string },
  nowMs: number = Date.now()
): Promise<ParcelRateLimitResult> {
  const config = PARCEL_LIMITS[kind];
  if (!config) {
    return { ok: true };
  }

  // 1. 사용자 속도 제한 (키에 이메일·비밀 금지, 네임스페이스 격리)
  if ('user' in config && config.user) {
    const userKey = `parcel:req:${kind}:u:${target.cc}:${target.uid}`;
    const userRes = await checkRateLimit(userKey, config.user.limit, config.user.windowSeconds);
    if (!userRes.success) {
      const retryAfterSec = Math.max(1, Math.ceil((userRes.reset - nowMs) / 1000));
      return { ok: false, code: 'RATE_LIMITED', retryAfterSec };
    }
  }

  // 2. 회사 속도 제한
  if ('company' in config && config.company) {
    const compKey = `parcel:req:${kind}:c:${target.cc}`;
    const compRes = await checkRateLimit(compKey, config.company.limit, config.company.windowSeconds);
    if (!compRes.success) {
      const retryAfterSec = Math.max(1, Math.ceil((compRes.reset - nowMs) / 1000));
      return { ok: false, code: 'RATE_LIMITED', retryAfterSec };
    }
  }

  return { ok: true };
}

export async function checkParcelLimit(
  target: { cc: string },
  nowMs: number = Date.now()
): Promise<ParcelRateLimitResult> {
  const compKey = `parcel:vendor:${target.cc}`;
  const cfg = PARCEL_LIMITS.vendor_call.company;
  const res = await checkRateLimit(compKey, cfg.limit, cfg.windowSeconds);
  if (!res.success) {
    const retryAfterSec = Math.max(1, Math.ceil((res.reset - nowMs) / 1000));
    return { ok: false, code: 'RATE_LIMITED', retryAfterSec };
  }
  return { ok: true };
}

export const VENDOR_BACKOFF_MS = 5 * 60 * 1000; // 5분 = 300,000ms

const vendorBackoffMap = new Map<string, number>();

export function markVendorBackoff(vendor: string, nowMs: number): void {
  vendorBackoffMap.set(vendor, nowMs + VENDOR_BACKOFF_MS);
}

export function isVendorBackedOff(vendor: string, nowMs: number): boolean {
  const until = vendorBackoffMap.get(vendor);
  if (until === undefined) {
    return false;
  }
  if (nowMs >= until) {
    vendorBackoffMap.delete(vendor);
    return false;
  }
  return true;
}

export function clearVendorBackoffs(): void {
  vendorBackoffMap.clear();
}
