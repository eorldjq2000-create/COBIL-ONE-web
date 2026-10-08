import { Timestamp } from 'firebase-admin/firestore';
import { isIntegrationEnabled } from '@/lib/integrations/integrationPolicy';
import { decryptWebhookSecret, buildWebhookHeaders } from './webhookCrypto';
import { postWebhook } from './webhookSender';
import { deliverToEndpoint, markEndpointHealth } from './webhookDelivery';
import { WEBHOOK_TEST_EVENT, webhookEventId, buildWebhookPayload, serializeWebhookBody } from './webhookEvents';
import { validateEndpointId } from './webhookAdmin';

export const DELIVERY_ID_REGEX = /^evt_[0-9a-f]{32}__ep[0-9a-f]{12}$/;
export const validateDeliveryId = (id: unknown): id is string => typeof id === 'string' && DELIVERY_ID_REGEX.test(id);

export interface ResendDeliveryInfo {
  id: string;
  status: string;
  attempts: number;
  last_status: number | null;
  last_error: string | null;
}

async function getActiveEndpoint(db: any, cc: string, epId: string) {
  if (!(await isIntegrationEnabled('customer_webhook', db))) return { ok: false as const, status: 503, error: 'WEBHOOKS_DISABLED' };
  const cfgDoc = await db.collection('WebhookConfigs').doc(cc).get();
  if (!cfgDoc?.exists) return { ok: false as const, status: 404, error: 'NOT_FOUND' };
  const cfg = typeof cfgDoc.data === 'function' ? cfgDoc.data() : cfgDoc.data;
  const ep = cfg?.endpoints?.[epId];
  if (!ep) return { ok: false as const, status: 404, error: 'NOT_FOUND' };
  if (ep.status === 'DISABLED') return { ok: false as const, status: 409, error: 'ENDPOINT_DISABLED' };
  return { ok: true as const, endpoint: ep };
}

export async function testWebhookEndpoint(
  db: any,
  opts: { company_code: string; epId: string; nowMs?: number }
): Promise<{ ok: boolean; status: number; status_code: number | null; error: string | null }> {
  const epRes = await getActiveEndpoint(db, opts.company_code, opts.epId);
  if (!epRes.ok) return { ok: false, status: epRes.status, status_code: null, error: epRes.error };
  const { endpoint } = epRes;
  let plainSecret: string;
  try {
    plainSecret = decryptWebhookSecret(endpoint.secret_enc || endpoint.secret);
  } catch {
    return { ok: false, status: 500, status_code: null, error: 'INVALID_CIPHERTEXT' };
  }
  const now = opts.nowMs ?? Date.now();
  const eventId = webhookEventId(WEBHOOK_TEST_EVENT, opts.company_code, `test_${now}`);
  const payload = buildWebhookPayload({ id: eventId, type: WEBHOOK_TEST_EVENT, company_code: opts.company_code, data: { ping: true }, now });
  const body = serializeWebhookBody(payload);
  const headers = buildWebhookHeaders({ secret: plainSecret, msgId: eventId, body });
  const res = await postWebhook(endpoint.url, body, headers);
  return { ok: res.ok, status: 200, status_code: res.status, error: res.error };
}

export async function resendSingleDelivery(
  db: any,
  opts: { company_code: string; deliveryId: string; nowMs?: number }
): Promise<{ ok: boolean; status: number; error: string | null; delivery?: ResendDeliveryInfo }> {
  if (!validateDeliveryId(opts.deliveryId)) return { ok: false, status: 400, error: 'INVALID_DELIVERY_ID' };
  if (!(await isIntegrationEnabled('customer_webhook', db))) return { ok: false, status: 503, error: 'WEBHOOKS_DISABLED' };
  const delDoc = await db.collection('Companies').doc(opts.company_code).collection('WebhookDeliveries').doc(opts.deliveryId).get();
  if (!delDoc?.exists) return { ok: false, status: 404, error: 'NOT_FOUND' };
  const delData = typeof delDoc.data === 'function' ? delDoc.data() : delDoc.data;
  if (delData?.company_code && delData.company_code !== opts.company_code) return { ok: false, status: 404, error: 'NOT_FOUND' };

  const epRes = await getActiveEndpoint(db, opts.company_code, delData?.endpoint_id);
  if (!epRes.ok) return { ok: false, status: epRes.status, error: epRes.error };
  const { endpoint } = epRes;

  const attemptsBefore = typeof delData?.attempts === 'number' ? delData.attempts : 1;
  const epConfig = { ...endpoint, secret: endpoint.secret || endpoint.secret_enc };
  const body = typeof delData?.body === 'string' ? delData.body : JSON.stringify(delData?.body || {});
  const eventId = delData?.event_id || opts.deliveryId.split('__')[0];

  const deliveryResult = await deliverToEndpoint({
    db, cc: opts.company_code, epId: delData?.endpoint_id, endpoint: epConfig,
    eventId, type: delData?.type || '', body, attemptsBefore,
  });

  const nowMs = opts.nowMs ?? Date.now();
  const updatePayload: Record<string, any> = {
    attempts: deliveryResult.attempts, last_status: deliveryResult.status,
    last_error: deliveryResult.error, updated_at: Timestamp.fromMillis(nowMs),
  };
  if (deliveryResult.ok) {
    updatePayload.status = 'DELIVERED';
    updatePayload.last_error = null;
    updatePayload.delivered_at = Timestamp.fromMillis(nowMs);
  } else {
    updatePayload.status = deliveryResult.state;
  }

  await delDoc.ref.update(updatePayload);
  await markEndpointHealth(db, opts.company_code, delData?.endpoint_id, endpoint, deliveryResult.ok);
  return {
    ok: deliveryResult.ok, status: 200, error: null,
    delivery: { id: opts.deliveryId, status: updatePayload.status, attempts: deliveryResult.attempts, last_status: deliveryResult.status, last_error: updatePayload.last_error },
  };
}

export async function resendFailedBatch(
  db: any,
  opts: { company_code: string; epId: string; nowMs?: number; budgetMs?: number }
): Promise<{ ok: boolean; status: number; error?: string; sent?: number; delivered?: number; failed?: number; skipped?: number }> {
  if (!validateEndpointId(opts.epId)) return { ok: false, status: 400, error: 'INVALID_ENDPOINT_ID' };
  const epRes = await getActiveEndpoint(db, opts.company_code, opts.epId);
  if (!epRes.ok) return { ok: false, status: epRes.status, error: epRes.error };
  const { endpoint } = epRes;

  const delSnap = await db.collection('Companies').doc(opts.company_code).collection('WebhookDeliveries').where('status', 'in', ['RETRY', 'DEAD']).get();
  const items = (delSnap?.docs || []).map((d: any) => ({
    ref: d.ref || d, id: d.id, data: (typeof d.data === 'function' ? d.data() : d.data) || {},
  })).filter((x: any) => x.data.endpoint_id === opts.epId);

  items.sort((a: any, b: any) => {
    const getMs = (v: any) => typeof v === 'number' ? v : (v?.toMillis ? v.toMillis() : (typeof v === 'string' ? new Date(v).getTime() : 0));
    return getMs(b.data.created_at) - getMs(a.data.created_at);
  });

  const candidates = items.slice(0, 20);
  const start = Date.now(), budget = opts.budgetMs ?? 20000;
  let sent = 0, delivered = 0, failed = 0, skipped = 0, hasFailed = false;
  const epConfig = { ...endpoint, secret: endpoint.secret || endpoint.secret_enc };

  for (const item of candidates) {
    if (hasFailed || Date.now() - start >= budget) { skipped++; continue; }
    sent++;
    const attemptsBefore = typeof item.data.attempts === 'number' ? item.data.attempts : 1;
    const body = typeof item.data.body === 'string' ? item.data.body : JSON.stringify(item.data.body || {});
    const eventId = item.data.event_id || item.id.split('__')[0];
    const deliveryResult = await deliverToEndpoint({
      db, cc: opts.company_code, epId: opts.epId, endpoint: epConfig,
      eventId, type: item.data.type || '', body, attemptsBefore,
    });
    const nowMs = opts.nowMs !== undefined ? opts.nowMs + (Date.now() - start) : Date.now();
    if (deliveryResult.ok) {
      delivered++;
      await item.ref.update({
        status: 'DELIVERED', attempts: deliveryResult.attempts, last_status: deliveryResult.status,
        last_error: null, delivered_at: Timestamp.fromMillis(nowMs), updated_at: Timestamp.fromMillis(nowMs),
      });
      await markEndpointHealth(db, opts.company_code, opts.epId, endpoint, true);
    } else {
      failed++;
      hasFailed = true;
      await item.ref.update({
        status: deliveryResult.state, attempts: deliveryResult.attempts, last_status: deliveryResult.status,
        last_error: deliveryResult.error, updated_at: Timestamp.fromMillis(nowMs),
      });
      await markEndpointHealth(db, opts.company_code, opts.epId, endpoint, false);
    }
  }
  return { ok: true, status: 200, sent, delivered, failed, skipped };
}
