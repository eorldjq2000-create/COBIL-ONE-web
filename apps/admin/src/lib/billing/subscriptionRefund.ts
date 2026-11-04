import { adminDb } from '@/lib/firebase-admin';
import { SubscriptionRefundRequestItem } from './subscriptionRefundTypes';

export type { SubscriptionRefundRequestItem } from './subscriptionRefundTypes';
export { isEffectiveCanc } from './subscriptionRefundTypes';
export { approveSubscriptionRefund } from './subscriptionRefundApprove';
export { rejectSubscriptionRefund } from './subscriptionRefundReject';
export { autoApproveOverdueConsumer } from './subscriptionRefundAuto';

export async function listSubscriptionRefundRequests(): Promise<SubscriptionRefundRequestItem[]> {
  const snap = await adminDb
    .collection('SubscriptionRefundRequests')
    .where('status', 'in', ['REQUESTED', 'PG_REQUESTED'])
    .get();

  if (snap.empty) return [];
  const rawDocs = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as any) }));
  const companyCodes = Array.from(new Set(rawDocs.map((d) => d.company_code).filter(Boolean)));
  const companyMap: Record<string, string> = {};

  await Promise.all(
    companyCodes.map(async (cc) => {
      try {
        const cSnap = await adminDb.collection('Companies').doc(cc).get();
        if (cSnap.exists) {
          const d = cSnap.data();
          companyMap[cc] = d?.name || d?.company_name || d?.companyName || cc;
        }
      } catch {
        companyMap[cc] = cc;
      }
    })
  );

  return rawDocs.map((item) => ({
    ...item,
    company_name: companyMap[item.company_code] || item.company_code,
  }));
}
