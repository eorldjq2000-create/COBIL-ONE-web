import { Timestamp } from 'firebase-admin/firestore';
import { isIntegrationEnabled, isPaidPlan } from '@/lib/integrations/integrationPolicy';
import { toEpochMs } from '@/lib/subscription/trialRule';
import { deliverToEndpoint, markEndpointHealth } from './webhookDelivery';

export interface WebhookMaintenanceSummary {
  companies: number;
  retried: number;
  delivered: number;
  dead: number;
  disabled: number;
  purged: number;
}

export interface WebhookMaintenanceOptions {
  nowMs?: number;
  budgetMs?: number;
}

const DEFAULT_BUDGET_MS = 20000;
const RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const AUTO_FAILING_WINDOW_MS = 72 * 60 * 60 * 1000;

export async function runWebhookMaintenance(
  db: any,
  options?: WebhookMaintenanceOptions
): Promise<WebhookMaintenanceSummary> {
  const summary: WebhookMaintenanceSummary = {
    companies: 0, retried: 0, delivered: 0, dead: 0, disabled: 0, purged: 0,
  };
  if (!db) return summary;
  if (!(await isIntegrationEnabled('customer_webhook', db))) return summary;

  const budget = options?.budgetMs ?? DEFAULT_BUDGET_MS;
  const startWallClock = Date.now();
  const getNowMs = (): number =>
    options?.nowMs !== undefined ? options.nowMs + (Date.now() - startWallClock) : Date.now();
  const isBudgetExhausted = () => Date.now() - startWallClock >= budget;

  const configsSnap = await db.collection('WebhookConfigs').get();
  if (!configsSnap?.docs || configsSnap.docs.length === 0) return summary;

  const failedEndpointsThisRun = new Set<string>();

  for (const configDoc of configsSnap.docs) {
    if (isBudgetExhausted()) break;
    const cc = configDoc.id;
    const configData = (typeof configDoc.data === 'function' ? configDoc.data() : configDoc.data) || {};
    const endpointsMap: Record<string, any> = configData.endpoints || {};
    summary.companies++;

    const currentNowMs = getNowMs();
    const companySnap = await db.collection('Companies').doc(cc).get();
    const companyData = companySnap?.exists
      ? (typeof companySnap.data === 'function' ? companySnap.data() : companySnap.data)
      : null;
    const paid = isPaidPlan(companyData, currentNowMs);

    if (!paid) {
      const updatePayload: Record<string, any> = {};
      for (const [epId, ep] of Object.entries(endpointsMap)) {
        if (ep && (ep.status !== 'DISABLED' || ep.disabled_reason !== 'PLAN_ENDED')) {
          updatePayload[`endpoints.${epId}.status`] = 'DISABLED';
          updatePayload[`endpoints.${epId}.disabled_reason`] = 'PLAN_ENDED';
          summary.disabled++;
        }
      }
      if (Object.keys(updatePayload).length > 0) {
        await configDoc.ref.update(updatePayload);
      }

      const retrySnap = await db.collection('Companies').doc(cc).collection('WebhookDeliveries').where('status', '==', 'RETRY').limit(100).get();
      for (const delDoc of retrySnap.docs) {
        if (isBudgetExhausted()) break;
        await delDoc.ref.update({
          status: 'DEAD',
          last_error: 'ENDPOINT_INACTIVE',
          updated_at: Timestamp.fromMillis(getNowMs()),
        });
        summary.dead++;
      }
    } else {
      const retrySnap = await db.collection('Companies').doc(cc).collection('WebhookDeliveries').where('status', '==', 'RETRY').limit(100).get();
      for (const delDoc of retrySnap.docs) {
        if (isBudgetExhausted()) break;
        const delData = (typeof delDoc.data === 'function' ? delDoc.data() : delDoc.data) || {};
        const epId = delData.endpoint_id;
        const endpoint = endpointsMap[epId];

        if (!endpoint || endpoint.status !== 'ACTIVE') {
          await delDoc.ref.update({
            status: 'DEAD',
            last_error: 'ENDPOINT_INACTIVE',
            updated_at: Timestamp.fromMillis(getNowMs()),
          });
          summary.dead++;
          continue;
        }

        if (failedEndpointsThisRun.has(epId)) continue;

        summary.retried++;
        const attemptsBefore = typeof delData.attempts === 'number' ? delData.attempts : 1;
        const epConfig = { ...endpoint, secret: endpoint.secret || endpoint.secret_enc };
        const deliveryResult = await deliverToEndpoint({
          db, cc, epId, endpoint: epConfig,
          eventId: delData.event_id || '',
          type: delData.type || '',
          body: typeof delData.body === 'string' ? delData.body : JSON.stringify(delData.body || {}),
          attemptsBefore,
        });

        if (deliveryResult.ok) {
          summary.delivered++;
          await delDoc.ref.update({
            status: 'DELIVERED',
            attempts: deliveryResult.attempts,
            last_status: deliveryResult.status,
            last_error: null,
            delivered_at: Timestamp.fromMillis(getNowMs()),
            updated_at: Timestamp.fromMillis(getNowMs()),
          });
          await markEndpointHealth(db, cc, epId, endpoint, true);
        } else {
          failedEndpointsThisRun.add(epId);
          if (deliveryResult.state === 'DEAD') summary.dead++;

          await delDoc.ref.update({
            status: deliveryResult.state,
            attempts: deliveryResult.attempts,
            last_status: deliveryResult.status,
            last_error: deliveryResult.error,
            updated_at: Timestamp.fromMillis(getNowMs()),
          });

          const failingSinceMs = toEpochMs(endpoint.failing_since);
          const currentMs = getNowMs();
          if (failingSinceMs !== null && currentMs - failingSinceMs >= AUTO_FAILING_WINDOW_MS) {
            await configDoc.ref.update({
              [`endpoints.${epId}.status`]: 'DISABLED',
              [`endpoints.${epId}.disabled_reason`]: 'AUTO_FAILING',
            });
            endpoint.status = 'DISABLED';
            endpoint.disabled_reason = 'AUTO_FAILING';
            summary.disabled++;

            await db.collection('System_DLQ').add({
              company_code: cc,
              type: 'dlq_alert',
              source: 'WEBHOOK',
              endpoint_id: epId,
              error_reason: deliveryResult.error || 'AUTO_FAILING',
              resolved: false,
              created_at: Timestamp.fromMillis(currentMs),
            });
          } else {
            await markEndpointHealth(db, cc, epId, endpoint, false);
          }
        }
      }
    }

    if (!isBudgetExhausted() && summary.purged < 300) {
      const purgeLimit = Math.min(300 - summary.purged, 300);
      const cutoff = Timestamp.fromMillis(getNowMs() - RETENTION_MS);
      const purgeSnap = await db.collection('Companies').doc(cc).collection('WebhookDeliveries').where('created_at', '<', cutoff).limit(purgeLimit).get();
      for (const pDoc of purgeSnap.docs) {
        if (isBudgetExhausted()) break;
        await pDoc.ref.delete();
        summary.purged++;
      }
    }
  }

  return summary;
}
