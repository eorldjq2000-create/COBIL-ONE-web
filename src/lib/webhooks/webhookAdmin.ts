import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { toKstIso } from '@/lib/publicApi/entityView';
import { isIntegrationEnabled, isPaidPlan, getIntegrationLimits } from '@/lib/integrations/integrationPolicy';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { generateWebhookSecret, isWebhookKeyConfigured, encryptWebhookSecret } from './webhookCrypto';
import { WEBHOOK_EVENT_TYPES, type WebhookEventType } from './webhookEvents';
import { validateWebhookUrl, resolvePublicAddresses } from './ssrfGuard';

export interface WebhookEndpointItem { id: string; url_display: string; events: string[]; status: 'ACTIVE' | 'DISABLED'; disabled_reason: 'MANUAL' | 'AUTO_FAILING' | 'PLAN_ENDED' | null; failing: boolean; secret_hint: string; created_at: string | null; }
export interface WebhookDeliveryItem { id: string; type: string; endpoint_id: string; status: 'DELIVERED' | 'RETRY' | 'DEAD'; attempts: number; last_status: number | null; last_error: string | null; created_at: string | null; }
export interface CreateEndpointInput { url: string; events: WebhookEventType[]; }
export interface PatchEndpointInput { events?: WebhookEventType[]; status?: 'ACTIVE' | 'DISABLED'; }

export const isRepresentative = (u?: { role?: string; rank?: string } | null): boolean => Boolean(u && (u.role === 'master' || u.rank === '대표'));
export const validateEndpointId = (id: unknown): id is string => typeof id === 'string' && /^ep[0-9a-f]{12}$/.test(id);
export function computeUrlDisplay(rawUrl: string): string {
  try { const u = new URL(rawUrl); return (u.origin + u.pathname).slice(0, 200); } catch { return rawUrl.slice(0, 200); }
}

function parseEvents(events: unknown): { valid: true; data: WebhookEventType[] } | { valid: false; error: string } {
  if (!Array.isArray(events) || events.length === 0) return { valid: false, error: 'events는 비어있지 않은 배열이어야 합니다.' };
  const seen = new Set<string>();
  for (const ev of events) {
    if (typeof ev !== 'string' || !WEBHOOK_EVENT_TYPES.includes(ev as any)) return { valid: false, error: `유효하지 않은 이벤트: ${String(ev)}` };
    if (seen.has(ev)) return { valid: false, error: `중복된 이벤트: ${ev}` };
    seen.add(ev);
  }
  return { valid: true, data: events as WebhookEventType[] };
}

export function validateCreateEndpointBody(b: unknown): { valid: true; data: CreateEndpointInput } | { valid: false; error: string } {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { valid: false, error: '본문은 객체여야 합니다.' };
  for (const k of Object.keys(b)) { if (!['url', 'events'].includes(k)) return { valid: false, error: `알 수 없는 속성: ${k}` }; }
  const r = b as Record<string, unknown>;
  if (typeof r.url !== 'string') return { valid: false, error: 'url은 문자열이어야 합니다.' };
  const ev = parseEvents(r.events);
  if (!ev.valid) return ev;
  return { valid: true, data: { url: r.url, events: ev.data } };
}

export function validatePatchEndpointBody(b: unknown): { valid: true; data: PatchEndpointInput } | { valid: false; error: string } {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { valid: false, error: '본문은 객체여야 합니다.' };
  for (const k of Object.keys(b)) { if (!['events', 'status'].includes(k)) return { valid: false, error: `알 수 없는 속성: ${k}` }; }
  const r = b as Record<string, unknown>;
  if (r.events === undefined && r.status === undefined) return { valid: false, error: '변경할 속성을 지정해야 합니다.' };
  let evList: WebhookEventType[] | undefined;
  if (r.events !== undefined) { const ev = parseEvents(r.events); if (!ev.valid) return ev; evList = ev.data; }
  let st: 'ACTIVE' | 'DISABLED' | undefined;
  if (r.status !== undefined) {
    if (r.status !== 'ACTIVE' && r.status !== 'DISABLED') return { valid: false, error: 'status는 ACTIVE 또는 DISABLED여야 합니다.' };
    st = r.status;
  }
  return { valid: true, data: { events: evList, status: st } };
}

export async function getWebhookSettings(db: any, cc: string) {
  const [enabled, limits, compSnap, configSnap, delSnap] = await Promise.all([
    isIntegrationEnabled('customer_webhook', db), getIntegrationLimits(db),
    db.collection('Companies').doc(cc).get(), db.collection('WebhookConfigs').doc(cc).get(),
    db.collection('Companies').doc(cc).collection('WebhookDeliveries').orderBy('created_at', 'desc').limit(50).get(),
  ]);
  const cData = compSnap.exists ? (typeof compSnap.data === 'function' ? compSnap.data() : compSnap.data) : null;
  const cfg = configSnap.exists ? (typeof configSnap.data === 'function' ? configSnap.data() : configSnap.data) : null;
  const epMap = (cfg?.endpoints && typeof cfg.endpoints === 'object') ? cfg.endpoints : {};
  const endpoints: WebhookEndpointItem[] = Object.entries(epMap).map(([id, ep]: [string, any]) => ({
    id, url_display: ep?.url_display || '', events: Array.isArray(ep?.events) ? ep.events : [],
    status: ep?.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE', disabled_reason: ep?.disabled_reason ?? null,
    failing: Boolean(ep?.failing_since), secret_hint: ep?.secret_hint || '', created_at: toKstIso(ep?.created_at),
  }));
  const deliveries: WebhookDeliveryItem[] = (delSnap?.docs || []).map((s: any) => {
    const d = (typeof s.data === 'function' ? s.data() : s.data) || {};
    return {
      id: s.id, type: d.type || '', endpoint_id: d.endpoint_id || '', status: d.status || 'DELIVERED',
      attempts: typeof d.attempts === 'number' ? d.attempts : 1, last_status: d.last_status ?? null,
      last_error: d.last_error ?? null, created_at: toKstIso(d.created_at),
    };
  });
  return {
    enabled, key_configured: isWebhookKeyConfigured(), plan_paid: isPaidPlan(cData, Date.now()),
    max_endpoints: limits.webhook_max_endpoints, endpoints, deliveries,
  };
}

export async function createEndpoint(
  db: any, p: { company_code: string; operatorUid: string; url: string; events: WebhookEventType[]; nowMs?: number }
) {
  if (!(await isIntegrationEnabled('customer_webhook', db))) return { ok: false as const, status: 503, error: 'WEBHOOKS_DISABLED', code: 'WEBHOOKS_DISABLED' };
  const cSnap = await db.collection('Companies').doc(p.company_code).get();
  const cData = cSnap.exists ? (typeof cSnap.data === 'function' ? cSnap.data() : cSnap.data) : null;
  if (!isPaidPlan(cData, p.nowMs ?? Date.now())) return { ok: false as const, status: 403, error: 'PLAN_REQUIRED', code: 'PLAN_REQUIRED' };
  if (!isWebhookKeyConfigured()) return { ok: false as const, status: 503, error: 'WEBHOOK_KEY_MISSING', code: 'WEBHOOK_KEY_MISSING' };
  const sRes = validateWebhookUrl(p.url);
  if (!sRes.ok) return { ok: false as const, status: 400, error: 'URL_NOT_ALLOWED', code: 'URL_NOT_ALLOWED', reason: sRes.code };
  const dRes = await resolvePublicAddresses(new URL(sRes.url).hostname);
  if (!dRes.ok) return { ok: false as const, status: 400, error: 'URL_NOT_ALLOWED', code: 'URL_NOT_ALLOWED', reason: dRes.code };

  const limits = await getIntegrationLimits(db);
  const epId = `ep${crypto.randomBytes(6).toString('hex')}`;
  const url_display = computeUrlDisplay(sRes.url);
  const secret = generateWebhookSecret();
  const epData = {
    url: sRes.url, url_display, events: p.events, secret_enc: encryptWebhookSecret(secret), secret_hint: secret.slice(-4),
    status: 'ACTIVE', disabled_reason: null, failing_since: null, created_at: FieldValue.serverTimestamp(),
    created_by: p.operatorUid, updated_at: FieldValue.serverTimestamp(),
  };
  const cfgRef = db.collection('WebhookConfigs').doc(p.company_code);
  const txRes = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(cfgRef);
    const exists = snap && (typeof snap.exists === 'boolean' ? snap.exists : Boolean(snap.exists));
    const d = exists ? (typeof snap.data === 'function' ? snap.data() : snap.data) : null;
    const cur = (d && d.endpoints && typeof d.endpoints === 'object') ? d.endpoints : {};
    if (Object.keys(cur).length >= limits.webhook_max_endpoints) return { limitReached: true };
    if (!exists) tx.set(cfgRef, { company_code: p.company_code, updated_at: FieldValue.serverTimestamp(), endpoints: { [epId]: epData } }, { merge: true });
    else tx.update(cfgRef, { [`endpoints.${epId}`]: epData, updated_at: FieldValue.serverTimestamp() });
    return { limitReached: false };
  });
  if (txRes.limitReached) return { ok: false as const, status: 409, error: 'ENDPOINT_LIMIT_REACHED', code: 'ENDPOINT_LIMIT_REACHED' };

  try {
    await logWORMEvent({
      company_code: p.company_code, operator_uid: p.operatorUid, actionType: 'CREATE',
      targetModule: 'WEBHOOK_ENDPOINT', targetId: epId, after_state: { url_display, events: p.events },
    });
  } catch (e) { console.error('[WORM] create log failed', e); }

  return {
    ok: true as const, status: 200, secret,
    endpoint: {
      id: epId, url_display, events: p.events, status: 'ACTIVE' as const, disabled_reason: null,
      failing: false, secret_hint: secret.slice(-4), created_at: toKstIso(p.nowMs ?? Date.now()),
    },
  };
}

export async function patchEndpoint(
  db: any, p: { company_code: string; operatorUid: string; epId: string; input: PatchEndpointInput; nowMs?: number }
) {
  if (!(await isIntegrationEnabled('customer_webhook', db))) return { ok: false as const, status: 503, error: 'WEBHOOKS_DISABLED', code: 'WEBHOOKS_DISABLED' };
  if (p.input.status === 'ACTIVE') {
    const cSnap = await db.collection('Companies').doc(p.company_code).get();
    const cData = cSnap.exists ? (typeof cSnap.data === 'function' ? cSnap.data() : cSnap.data) : null;
    if (!isPaidPlan(cData, p.nowMs ?? Date.now())) return { ok: false as const, status: 403, error: 'PLAN_REQUIRED', code: 'PLAN_REQUIRED' };
  }
  const cfgRef = db.collection('WebhookConfigs').doc(p.company_code);
  const txRes = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(cfgRef);
    const exists = snap && (typeof snap.exists === 'boolean' ? snap.exists : Boolean(snap.exists));
    if (!exists) return { notFound: true };
    const d = typeof snap.data === 'function' ? snap.data() : snap.data;
    const cur = d?.endpoints?.[p.epId];
    if (!cur) return { notFound: true };
    const u: Record<string, any> = { updated_at: FieldValue.serverTimestamp() };
    if (p.input.events !== undefined) { u[`endpoints.${p.epId}.events`] = p.input.events; u[`endpoints.${p.epId}.updated_at`] = FieldValue.serverTimestamp(); }
    if (p.input.status !== undefined) {
      u[`endpoints.${p.epId}.status`] = p.input.status; u[`endpoints.${p.epId}.updated_at`] = FieldValue.serverTimestamp();
      if (p.input.status === 'ACTIVE') { u[`endpoints.${p.epId}.failing_since`] = null; u[`endpoints.${p.epId}.disabled_reason`] = null; }
      else if (p.input.status === 'DISABLED') { u[`endpoints.${p.epId}.disabled_reason`] = 'MANUAL'; }
    }
    tx.update(cfgRef, u);
    return { notFound: false, events: p.input.events ?? cur.events, status: p.input.status ?? cur.status };
  });
  if (txRes.notFound) return { ok: false as const, status: 404, error: 'NOT_FOUND', code: 'NOT_FOUND' };
  try {
    await logWORMEvent({
      company_code: p.company_code, operator_uid: p.operatorUid, actionType: 'UPDATE',
      targetModule: 'WEBHOOK_ENDPOINT', targetId: p.epId, after_state: { events: txRes.events, status: txRes.status },
    });
  } catch (e) { console.error('[WORM] patch log failed', e); }
  return { ok: true as const, status: 200 };
}

export async function deleteEndpoint(db: any, p: { company_code: string; operatorUid: string; epId: string }) {
  const cfgRef = db.collection('WebhookConfigs').doc(p.company_code);
  const txRes = await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(cfgRef);
    const exists = snap && (typeof snap.exists === 'boolean' ? snap.exists : Boolean(snap.exists));
    if (!exists) return { notFound: true };
    const d = typeof snap.data === 'function' ? snap.data() : snap.data;
    if (!d?.endpoints?.[p.epId]) return { notFound: true };
    tx.update(cfgRef, { [`endpoints.${p.epId}`]: FieldValue.delete(), updated_at: FieldValue.serverTimestamp() });
    return { notFound: false };
  });
  if (txRes.notFound) return { ok: false as const, status: 404, error: 'NOT_FOUND', code: 'NOT_FOUND' };
  try {
    await logWORMEvent({
      company_code: p.company_code, operator_uid: p.operatorUid, actionType: 'DELETE',
      targetModule: 'WEBHOOK_ENDPOINT', targetId: p.epId,
    });
  } catch (e) { console.error('[WORM] delete log failed', e); }
  return { ok: true as const, status: 200 };
}
