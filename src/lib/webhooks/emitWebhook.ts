import { after } from 'next/server';
import { isIntegrationEnabled } from '@/lib/integrations/integrationPolicy';
import {
  WEBHOOK_TEST_EVENT,
  webhookEventId,
  buildWebhookPayload,
  serializeWebhookBody,
  loadEventData,
} from './webhookEvents';
import {
  deliverToEndpoint,
  markEndpointHealth,
  type WebhookEndpointConfig,
} from './webhookDelivery';

export async function runEmit(
  cc: string,
  type: string,
  entityKey: string,
  data?: Record<string, unknown>,
  dbInstance?: any
): Promise<void> {
  try {
    let db = dbInstance;
    if (!db) {
      const { adminDb } = await import('@/lib/firebaseAdmin');
      db = adminDb;
    }
    if (!db) return;

    // 1. 킬스위치 확인 (60초 캐시)
    const enabled = await isIntegrationEnabled('customer_webhook', db);
    if (!enabled) return;

    // 2. WebhookConfigs/{cc} 1번 읽기
    const configSnap = await db.collection('WebhookConfigs').doc(cc).get();
    if (!configSnap || !configSnap.exists) return;
    const configData =
      typeof configSnap.data === 'function' ? configSnap.data() : configSnap.data;
    if (!configData || typeof configData !== 'object') return;

    const endpoints = configData.endpoints;
    if (!endpoints || typeof endpoints !== 'object') return;

    const targetEndpoints: Array<{ id: string; config: WebhookEndpointConfig }> = [];
    for (const [epId, ep] of Object.entries(endpoints)) {
      if (!ep || typeof ep !== 'object') continue;
      const epConfig = ep as WebhookEndpointConfig;
      if (epConfig.status !== 'ACTIVE') continue;
      if (Array.isArray(epConfig.events) && epConfig.events.includes(type)) {
        targetEndpoints.push({ id: epId, config: epConfig });
      }
    }

    if (targetEndpoints.length === 0) return;

    // 3. data가 없고 그 type에 로더가 있으면(수주만) 엔터티 읽기
    let payloadData = data;
    if (!payloadData) {
      if (type === 'sales_order.confirmed') {
        const loaded = await loadEventData(db, cc, type, entityKey);
        if (!loaded) return;
        payloadData = loaded;
      } else {
        return;
      }
    }

    // 4. payload & serialize
    const eventId = webhookEventId(type, cc, entityKey);
    const payload = buildWebhookPayload({
      id: eventId,
      type,
      company_code: cc,
      data: payloadData,
    });
    const body = serializeWebhookBody(payload);

    // 5. 엔드포인트별 병렬 처리 (Promise.allSettled)
    await Promise.allSettled(
      targetEndpoints.map(async ({ id: epId, config: endpoint }) => {
        const deliveryResult = await deliverToEndpoint({
          db,
          cc,
          epId,
          endpoint,
          eventId,
          type,
          body,
          attemptsBefore: 0,
        });

        // webhook.test는 전송 이력을 저장하지 않는다
        if (type !== WEBHOOK_TEST_EVENT) {
          const deliveryId = `${eventId}__${epId}`;
          const deliveryRecord = {
            id: deliveryId,
            event_id: eventId,
            company_code: cc,
            endpoint_id: epId,
            type,
            status: deliveryResult.state,
            attempts: deliveryResult.attempts,
            http_status: deliveryResult.status,
            error: deliveryResult.error,
            created_at: payload.timestamp,
            last_attempt_at: payload.timestamp,
          };

          try {
            await db
              .collection('WebhookDeliveries')
              .doc(deliveryId)
              .create(deliveryRecord);
          } catch (createErr: any) {
            const isAlreadyExists =
              createErr?.code === 6 ||
              createErr?.code === 'ALREADY_EXISTS' ||
              createErr?.code === 'already-exists' ||
              (typeof createErr?.message === 'string' &&
                createErr.message.includes('ALREADY_EXISTS'));
            if (!isAlreadyExists) {
              throw createErr;
            }
          }
        }

        // 6. 엔드포인트 건강 상태 전환 (바뀔 때만 쓰기)
        await markEndpointHealth(db, cc, epId, endpoint, deliveryResult.ok);
      })
    );
  } catch (err: any) {
    console.error('[webhook] emit failed', err?.code || 'UNKNOWN_ERROR');
  }
}

export function emitWebhook(
  cc: string,
  type: string,
  entityKey: string,
  data?: Record<string, unknown>
): void {
  try {
    after(async () => {
      try {
        await runEmit(cc, type, entityKey, data);
      } catch (err: any) {
        console.error('[webhook] emit failed', err?.code || 'UNKNOWN_ERROR');
      }
    });
  } catch {
    // 요청 범위 밖 — 생략
  }
}
