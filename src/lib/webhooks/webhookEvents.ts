import crypto from 'node:crypto';
import { toApiObject, toKstIso } from '@/lib/publicApi/entityView';

export const WEBHOOK_EVENT_TYPES = [
  'sales_order.confirmed',
  'shipment.created',
  'inventory.adjusted',
  'approval.completed',
  'tax_invoice.registered',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export const WEBHOOK_TEST_EVENT = 'webhook.test' as const;
export type WebhookAllEventType = WebhookEventType | typeof WEBHOOK_TEST_EVENT;

export const MAX_WEBHOOK_PAYLOAD_BYTES = 64 * 1024;

export interface WebhookPayload {
  id: string;
  type: string;
  version: 1;
  timestamp: string;
  company_code: string;
  data: Record<string, unknown>;
}

export function webhookEventId(type: string, cc: string, entityKey: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${type}|${cc}|${entityKey}`)
    .digest('hex')
    .slice(0, 32);
  return `evt_${hash}`;
}

export function buildWebhookPayload({
  id,
  type,
  company_code,
  data,
  now,
}: {
  id: string;
  type: string;
  company_code: string;
  data: Record<string, unknown>;
  now?: unknown;
}): WebhookPayload {
  const ts = toKstIso(now ?? Date.now()) ?? toKstIso(Date.now())!;
  return {
    id,
    type,
    version: 1,
    timestamp: ts,
    company_code,
    data,
  };
}

function truncateArrays(
  data: Record<string, unknown>,
  maxCount: number
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...data };
  for (const [k, v] of Object.entries(data)) {
    if (Array.isArray(v)) {
      if (v.length > maxCount || maxCount === 0) {
        next[k] = v.slice(0, maxCount);
        next[`${k}_truncated`] = true;
      }
    }
  }
  return next;
}

export function serializeWebhookBody(payload: WebhookPayload): string {
  let body = JSON.stringify(payload);
  if (Buffer.byteLength(body, 'utf8') <= MAX_WEBHOOK_PAYLOAD_BYTES) {
    return body;
  }

  const limits = [200, 50, 0];
  for (const lim of limits) {
    const truncatedData = truncateArrays(payload.data, lim);
    body = JSON.stringify({ ...payload, data: truncatedData });
    if (Buffer.byteLength(body, 'utf8') <= MAX_WEBHOOK_PAYLOAD_BYTES) {
      return body;
    }
  }

  return body;
}

export async function loadEventData(
  db: any,
  cc: string,
  type: string,
  entityKey: string
): Promise<Record<string, unknown> | null> {
  if (type !== 'sales_order.confirmed' || !db) {
    return null;
  }

  const snap = await db
    .collection('Companies')
    .doc(cc)
    .collection('SalesOrders')
    .doc(entityKey)
    .get();

  if (!snap || !snap.exists) {
    return null;
  }

  const raw = typeof snap.data === 'function' ? snap.data() : snap.data;
  if (!raw || typeof raw !== 'object' || raw.is_deleted === true) {
    return null;
  }

  return toApiObject('sales-orders', entityKey, raw);
}
