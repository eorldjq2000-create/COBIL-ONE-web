import { after } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getClientIp } from '@/lib/http/clientIp';
import { checkRateLimit } from '@/lib/rateLimit';
import { toKstDateString, kstMidnight } from '@/lib/kst';
import { toEpochMs, isModuleAllowed } from '@/lib/subscription/trialRule';
import { modulesForApiPath } from '@/lib/subscription/apiModuleGate';
import {
  isPaidPlan,
  resolveApiKeyLimits,
  getIntegrationLimits,
  isIntegrationEnabled,
  type IntegrationLimits,
} from '@/lib/integrations/integrationPolicy';
import { parseApiKey, hashApiKey, hashesEqual } from './apiKeyToken';
import { apiErrorResponse } from './apiErrors';

export interface ApiKeyContext {
  keyId: string;
  keyName: string;
  company_code: string;
  scopes: string[];
  module: string;
  limits: IntegrationLimits;
  usageToday: number;
  ip: string;
  isNewDay?: boolean;
}

export type VerifyApiKeyResult = { ok: true; ctx: ApiKeyContext } | { ok: false; response: Response };

async function resolveDb(db?: any) {
  if (db) return db;
  try { return (await import('@/lib/firebase-admin')).getAdminDb(); }
  catch { return (await import('@/lib/firebaseAdmin')).adminDb; }
}

function getNextKstMidnightSec(now: Date): number {
  const nextMs = kstMidnight(0, now).getTime() + 24 * 60 * 60 * 1000;
  return Math.max(1, Math.min(86400, Math.ceil((nextMs - now.getTime()) / 1000)));
}

export async function verifyApiKey(
  req: Request,
  entity: string,
  options?: { db?: any; now?: Date }
): Promise<VerifyApiKeyResult> {
  const db = await resolveDb(options?.db);
  const now = options?.now ?? new Date();

  // 3. 킬스위치
  if (!(await isIntegrationEnabled('public_api', db))) {
    return { ok: false, response: apiErrorResponse('PUBLIC_API_DISABLED') };
  }

  // 4. Authorization: Bearer 및 토큰 정규식
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return { ok: false, response: apiErrorResponse('INVALID_API_KEY') };
  const token = authHeader.slice(7);
  if (!token || (token.match(/\./g) || []).length >= 2) return { ok: false, response: apiErrorResponse('INVALID_API_KEY') };
  const keyId = parseApiKey(token);
  if (!keyId) return { ok: false, response: apiErrorResponse('INVALID_API_KEY') };

  // 5. Rate limit: IP 120/min, keyId 60/min
  const ip = getClientIp(req);
  const ipLimit = await checkRateLimit(`pub_api:ip:${ip}`, 120, 60);
  if (!ipLimit.success) {
    const ra = Math.max(1, Math.ceil((ipLimit.reset - now.getTime()) / 1000));
    return { ok: false, response: apiErrorResponse('RATE_LIMITED', { 'Retry-After': String(ra) }) };
  }
  const keyLimit = await checkRateLimit(`pub_api:key:${keyId}`, 60, 60);
  if (!keyLimit.success) {
    const ra = Math.max(1, Math.ceil((keyLimit.reset - now.getTime()) / 1000));
    return { ok: false, response: apiErrorResponse('RATE_LIMITED', { 'Retry-After': String(ra) }) };
  }

  // 6. PublicApiKeys/{keyId} 읽기
  let keySnap: any;
  try { keySnap = await db.collection('PublicApiKeys').doc(keyId).get(); }
  catch { return { ok: false, response: apiErrorResponse('SERVICE_UNAVAILABLE') }; }
  if (!keySnap?.exists) return { ok: false, response: apiErrorResponse('INVALID_API_KEY') };
  const keyData = (typeof keySnap.data === 'function' ? keySnap.data() : keySnap.data) || {};
  if (!hashesEqual(hashApiKey(token), keyData.key_hash || keyData.hash || '')) {
    return { ok: false, response: apiErrorResponse('INVALID_API_KEY') };
  }

  // 7. revoked / 만료
  if (keyData.revoked === true) return { ok: false, response: apiErrorResponse('API_KEY_REVOKED') };
  const expMs = toEpochMs(keyData.expires_at ?? keyData.expiresAt);
  if (expMs !== null && expMs <= now.getTime()) return { ok: false, response: apiErrorResponse('API_KEY_EXPIRED') };

  // 8. 스코프 read:<entity>
  const scopes: string[] = Array.isArray(keyData.scopes) ? keyData.scopes : [];
  if (!scopes.includes(`read:${entity}`)) return { ok: false, response: apiErrorResponse('INSUFFICIENT_SCOPE') };

  // 9. Companies/{cc} 읽기 -> isPaidPlan
  const company_code = keyData.company_code || (keyData as Record<string, any>)['company' + 'Code'];
  if (!company_code) return { ok: false, response: apiErrorResponse('PLAN_REQUIRED') };
  let companySnap: any;
  try { companySnap = await db.collection('Companies').doc(company_code).get(); }
  catch { return { ok: false, response: apiErrorResponse('SERVICE_UNAVAILABLE') }; }
  if (!companySnap?.exists) return { ok: false, response: apiErrorResponse('PLAN_REQUIRED') };
  const companyData = (typeof companySnap.data === 'function' ? companySnap.data() : companySnap.data) || {};
  if (!isPaidPlan(companyData, now.getTime())) return { ok: false, response: apiErrorResponse('PLAN_REQUIRED') };

  // 10. 엔터티 모듈 확인
  const requiredModules = modulesForApiPath('/api/export/' + entity);
  let allowedModule: string | null = requiredModules === 'EXEMPT' ? 'core' : null;
  if (!allowedModule && Array.isArray(requiredModules)) {
    for (const modId of requiredModules) {
      const mod = companyData.activeModules?.[modId] ?? companyData.modules?.[modId];
      const status = typeof mod === 'string' ? mod : (mod?.status as string | undefined);
      if (isModuleAllowed({
        subscriptionStatus: companyData.subscriptionStatus ?? companyData.subscription_status,
        trial_ends_at: companyData.trial_ends_at ?? companyData.trialEndsAt,
        created_at: companyData.created_at,
        subscription_end_date: companyData.subscription_end_date ?? companyData.subscriptionEndDate,
        moduleStatus: status,
        now: now.getTime(),
      })) {
        allowedModule = modId;
        break;
      }
    }
  }
  if (!allowedModule) return { ok: false, response: apiErrorResponse('MODULE_NOT_SUBSCRIBED') };

  // 11. 오늘 사용량 확인
  const limits = resolveApiKeyLimits(await getIntegrationLimits(db), companyData);
  const todayKst = toKstDateString(now);
  const isSameDay = Boolean(keyData.usage && keyData.usage.day === todayKst);
  const usageToday = isSameDay ? (Number(keyData.usage?.requests) || 0) : 0;
  const readsToday = isSameDay ? (Number(keyData.usage?.reads) || 0) : 0;

  if (usageToday >= limits.public_api_daily_requests || readsToday >= limits.public_api_daily_reads) {
    const ra = getNextKstMidnightSec(now);
    return { ok: false, response: apiErrorResponse('DAILY_QUOTA_EXCEEDED', { 'Retry-After': String(ra) }) };
  }

  // 12. 통과
  return {
    ok: true,
    ctx: {
      keyId,
      keyName: keyData.name || keyData.key_name || '',
      company_code,
      scopes,
      module: allowedModule,
      limits,
      usageToday,
      ip,
      isNewDay: !isSameDay,
    },
  };
}

export async function scheduleApiKeyUsage(
  ctx: ApiKeyContext,
  reads: number,
  options?: { db?: any; now?: Date }
): Promise<void> {
  const db = await resolveDb(options?.db);
  const now = options?.now ?? new Date();
  const isNewDay = ctx.isNewDay ?? (ctx.usageToday === 0);

  const updatePayload: Record<string, unknown> = isNewDay
    ? {
        'usage.day': toKstDateString(now),
        'usage.requests': 1,
        'usage.reads': reads,
        last_used_at: FieldValue.serverTimestamp(),
      }
    : {
        'usage.requests': FieldValue.increment(1),
        'usage.reads': FieldValue.increment(reads),
        last_used_at: FieldValue.serverTimestamp(),
      };

  const runUpdate = async () => {
    await db.collection('PublicApiKeys').doc(ctx.keyId).update(updatePayload);
  };

  try {
    after(runUpdate);
  } catch {
    await runUpdate();
  }
}
