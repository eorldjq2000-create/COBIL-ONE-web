import { toKstIso } from '@/lib/publicApi/entityView';
import {
  isWebhookKeyConfigured,
  decryptWebhookSecret,
  buildWebhookHeaders,
} from './webhookCrypto';
import { postWebhook } from './webhookSender';

export interface WebhookEndpointConfig {
  url: string;
  secret: string;
  status?: 'ACTIVE' | 'DISABLED';
  events?: string[];
  failing_since?: string | null;
  [key: string]: unknown;
}

export type DeliveryState = 'DELIVERED' | 'RETRY' | 'DEAD';

export interface DeliveryAttemptResult {
  ok: boolean;
  status: number | null;
  error: string | null;
  state: DeliveryState;
  attempts: number;
}

export function nextDeliveryState(
  attemptsBefore: number,
  result: { ok: boolean }
): DeliveryState {
  if (result.ok) {
    return 'DELIVERED';
  }
  const currentAttempts = attemptsBefore + 1;
  return currentAttempts >= 4 ? 'DEAD' : 'RETRY';
}

export async function markEndpointHealth(
  db: any,
  cc: string,
  epId: string,
  endpoint: { failing_since?: string | null },
  ok: boolean
): Promise<void> {
  if (!db) return;
  const fieldKey = `endpoints.${epId}.failing_since`;

  if (!ok) {
    if (endpoint.failing_since === null || endpoint.failing_since === undefined) {
      const failingAt = toKstIso(Date.now());
      await db
        .collection('WebhookConfigs')
        .doc(cc)
        .update({ [fieldKey]: failingAt });
      endpoint.failing_since = failingAt;
    }
  } else {
    if (endpoint.failing_since !== null && endpoint.failing_since !== undefined) {
      await db
        .collection('WebhookConfigs')
        .doc(cc)
        .update({ [fieldKey]: null });
      endpoint.failing_since = null;
    }
  }
}

export async function deliverToEndpoint({
  endpoint,
  eventId,
  body,
  attemptsBefore,
}: {
  db?: any;
  cc: string;
  epId: string;
  endpoint: WebhookEndpointConfig;
  eventId: string;
  type: string;
  body: string;
  attemptsBefore: number;
}): Promise<DeliveryAttemptResult> {
  if (!isWebhookKeyConfigured()) {
    return {
      ok: false,
      status: null,
      error: 'WEBHOOK_KEY_MISSING',
      state: nextDeliveryState(attemptsBefore, { ok: false }),
      attempts: attemptsBefore + 1,
    };
  }

  let plainSecret: string;
  try {
    plainSecret = decryptWebhookSecret(endpoint.secret);
  } catch {
    return {
      ok: false,
      status: null,
      error: 'INVALID_CIPHERTEXT',
      state: nextDeliveryState(attemptsBefore, { ok: false }),
      attempts: attemptsBefore + 1,
    };
  }

  const headers = buildWebhookHeaders({
    secret: plainSecret,
    msgId: eventId,
    body,
  });

  const sendResult = await postWebhook(endpoint.url, body, headers);
  const state = nextDeliveryState(attemptsBefore, sendResult);

  return {
    ok: sendResult.ok,
    status: sendResult.status,
    error: sendResult.error,
    state,
    attempts: attemptsBefore + 1,
  };
}
