import { adminDb } from '@/lib/firebase-admin';
import { approveSubscriptionRefund } from './subscriptionRefundApprove';

export async function autoApproveOverdueConsumer(now: Date, limit: number = 3) {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const snap = await adminDb
    .collection('SubscriptionRefundRequests')
    .where('status', '==', 'REQUESTED')
    .where('rule', '==', 'CONSUMER_WITHDRAWAL_7D')
    .where('requested_at', '<=', cutoff)
    .limit(limit)
    .get();

  if (snap.empty) return { success: true, count: 0, errors: [] };

  const systemSession = { email: 'system@cron', uid: 'system' };
  let successCount = 0;
  const errors: string[] = [];

  for (const doc of snap.docs) {
    try {
      const res = await approveSubscriptionRefund(systemSession, doc.id);
      if (res.success) {
        successCount++;
      } else {
        errors.push(`ID ${doc.id}: ${res.error}`);
      }
    } catch (err: any) {
      errors.push(`ID ${doc.id}: ${err.message}`);
    }
  }

  return { success: true, count: successCount, errors };
}
