import { FieldValue } from 'firebase-admin/firestore';
import { generateApiKey } from './apiKeyToken';
import { PUBLIC_API_SCOPES, type PublicApiScope, toKstIso } from './entityView';
import { toKstDateString } from '@/lib/kst';
import { toEpochMs } from '@/lib/subscription/trialRule';
import { isPaidPlan, isIntegrationEnabled, getIntegrationLimits, resolveApiKeyLimits, type IntegrationLimits } from '@/lib/integrations/integrationPolicy';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export interface CreateApiKeyInput { name: string; scopes: PublicApiScope[]; expires_in_days: 30 | 90 | 365; }
export interface ApiKeyItem {
  id: string; name: string; prefix: string; last4: string; scopes: string[];
  created_at: string | null; expires_at: string | null; revoked: boolean; last_used_at: string | null;
  usage: { requests: number; reads: number }; requests_today: number; reads_today: number;
}

export function isRepresentative(user?: { role?: string; rank?: string } | null): boolean {
  return Boolean(user && (user.role === 'master' || user.rank === '대표'));
}

export function validateCreateKeyBody(body: unknown): { valid: true; data: CreateApiKeyInput } | { valid: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { valid: false, error: '본문은 객체여야 합니다.' };
  const allowed = ['name', 'scopes', 'expires_in_days'];
  for (const k of Object.keys(body)) {
    if (!allowed.includes(k)) return { valid: false, error: `알 수 없는 속성: ${k}` };
  }
  const raw = body as Record<string, unknown>;
  if (typeof raw.name !== 'string') return { valid: false, error: 'name은 문자열이어야 합니다.' };
  const name = raw.name.trim();
  if (raw.name.length < 1 || raw.name.length > 40 || name.length === 0) return { valid: false, error: 'name은 1자 이상 40자 이하여야 합니다.' };
  if (!Array.isArray(raw.scopes) || raw.scopes.length === 0) return { valid: false, error: 'scopes는 비어있지 않은 배열이어야 합니다.' };
  const seen = new Set<string>();
  for (const s of raw.scopes) {
    if (typeof s !== 'string' || !PUBLIC_API_SCOPES.includes(s as any)) return { valid: false, error: `유효하지 않은 scope: ${String(s)}` };
    if (seen.has(s)) return { valid: false, error: `중복된 scope: ${s}` };
    seen.add(s);
  }
  const exp = raw.expires_in_days;
  if (exp !== 30 && exp !== 90 && exp !== 365) return { valid: false, error: 'expires_in_days는 30, 90, 365 중 하나여야 합니다.' };
  return { valid: true, data: { name, scopes: raw.scopes as PublicApiScope[], expires_in_days: exp } };
}

export async function createApiKey(
  db: any,
  params: { company_code: string; operatorUid: string; body: CreateApiKeyInput; now?: Date }
): Promise<{ ok: true; key: ApiKeyItem; token: string } | { ok: false; status: number; error: string }> {
  const now = params.now ?? new Date();
  if (!(await isIntegrationEnabled('public_api', db))) return { ok: false, status: 503, error: 'PUBLIC_API_DISABLED' };
  const compSnap = await db.collection('Companies').doc(params.company_code).get();
  const compData = compSnap.exists ? (typeof compSnap.data === 'function' ? compSnap.data() : compSnap.data) : null;
  if (!isPaidPlan(compData, now.getTime())) return { ok: false, status: 403, error: 'PLAN_REQUIRED' };

  const limits = resolveApiKeyLimits(await getIntegrationLimits(db), compData);
  const gen = generateApiKey();
  const nowMs = now.getTime();
  const expiresAtDate = new Date(nowMs + params.body.expires_in_days * 86400000);

  const txRes = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(db.collection('PublicApiKeys').where('company_code', '==', params.company_code));
    let active = 0;
    for (const doc of snap.docs) {
      const d = typeof doc.data === 'function' ? doc.data() : doc.data;
      if (d.revoked === true) continue;
      const exp = toEpochMs(d.expires_at ?? d.expiresAt);
      if (exp !== null && exp <= nowMs) continue;
      active++;
    }
    if (active >= limits.public_api_max_keys) return { limitReached: true };
    tx.create(db.collection('PublicApiKeys').doc(gen.keyId), {
      name: params.body.name, scopes: params.body.scopes, key_hash: gen.hash, hash: gen.hash,
      prefix: 'cbk_', last4: gen.last4, company_code: params.company_code, revoked: false,
      created_at: FieldValue.serverTimestamp(), expires_at: expiresAtDate, created_by: params.operatorUid,
    });
    return { limitReached: false };
  });

  if (txRes.limitReached) return { ok: false, status: 409, error: 'KEY_LIMIT_REACHED' };

  const expIso = toKstIso(expiresAtDate);
  try {
    await logWORMEvent({
      company_code: params.company_code, operator_uid: params.operatorUid,
      actionType: 'CREATE', targetModule: 'PUBLIC_API_KEY', targetId: gen.keyId,
      after_state: { name: params.body.name, scopes: params.body.scopes, expires_at: expIso },
    });
  } catch (e) { console.error('[WORM] create key log failed:', e); }

  return {
    ok: true,
    key: {
      id: gen.keyId, name: params.body.name, prefix: 'cbk_', last4: gen.last4, scopes: params.body.scopes,
      created_at: toKstIso(now), expires_at: expIso, revoked: false, last_used_at: null,
      usage: { requests: 0, reads: 0 }, requests_today: 0, reads_today: 0,
    },
    token: gen.token,
  };
}

export async function revokeApiKey(
  db: any,
  params: { company_code: string; operatorUid: string; keyId: string }
): Promise<{ ok: true; already_revoked?: boolean; revoked?: boolean } | { ok: false; status: number; error: string }> {
  const docRef = db.collection('PublicApiKeys').doc(params.keyId);
  const outcome = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) return { notFound: true };
    const d = typeof snap.data === 'function' ? snap.data() : snap.data;
    if (d.company_code !== params.company_code) return { notFound: true };
    if (d.revoked === true) return { alreadyRevoked: true };
    tx.update(docRef, { revoked: true, revoked_at: FieldValue.serverTimestamp(), revoked_by: params.operatorUid });
    return { revoked: true, name: d.name || '', scopes: Array.isArray(d.scopes) ? d.scopes : [], expires_at: toKstIso(d.expires_at ?? d.expiresAt) };
  });

  if (outcome.notFound) return { ok: false, status: 404, error: 'NOT_FOUND' };
  if (outcome.alreadyRevoked) return { ok: true, already_revoked: true };

  try {
    await logWORMEvent({
      company_code: params.company_code, operator_uid: params.operatorUid,
      actionType: 'DELETE', targetModule: 'PUBLIC_API_KEY', targetId: params.keyId,
      after_state: { name: outcome.name, scopes: outcome.scopes, expires_at: outcome.expires_at },
    });
  } catch (e) { console.error('[WORM] revoke key log failed:', e); }

  return { ok: true, revoked: true };
}

export async function listApiKeys(
  db: any,
  company_code: string,
  now?: Date
): Promise<{ keys: ApiKeyItem[]; limits: IntegrationLimits; enabled: boolean; plan_paid: boolean }> {
  const effNow = now ?? new Date();
  const compDoc = await db.collection('Companies').doc(company_code).get();
  const compData = compDoc.exists ? (typeof compDoc.data === 'function' ? compDoc.data() : compDoc.data) : null;
  const [enabled, limits, snap] = await Promise.all([
    isIntegrationEnabled('public_api', db),
    getIntegrationLimits(db).then((l) => resolveApiKeyLimits(l, compData)),
    db.collection('PublicApiKeys').where('company_code', '==', company_code).get(),
  ]);

  const todayKst = toKstDateString(effNow);
  const keys: ApiKeyItem[] = snap.docs.map((docSnap: any) => {
    const d = (typeof docSnap.data === 'function' ? docSnap.data() : docSnap.data) || {};
    const isToday = d.usage && d.usage.day === todayKst;
    const reqs = isToday ? (Number(d.usage.requests) || 0) : 0;
    const rds = isToday ? (Number(d.usage.reads) || 0) : 0;
    return {
      id: docSnap.id, name: d.name || '', prefix: d.prefix || 'cbk_', last4: d.last4 || '',
      scopes: Array.isArray(d.scopes) ? d.scopes : [],
      created_at: toKstIso(d.created_at), expires_at: toKstIso(d.expires_at ?? d.expiresAt),
      revoked: Boolean(d.revoked), last_used_at: toKstIso(d.last_used_at ?? d.lastUsedAt),
      usage: { requests: reqs, reads: rds }, requests_today: reqs, reads_today: rds,
    };
  });
  return { keys, limits, enabled, plan_paid: isPaidPlan(compData, effNow.getTime()) };
}
