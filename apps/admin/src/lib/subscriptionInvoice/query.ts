import { adminDb } from '@/lib/firebase-admin';
import { SubscriptionInvoiceDoc, SubscriptionInvoiceStatus } from './types';

export interface ListInvoicesParams {
  status?: SubscriptionInvoiceStatus | 'ALL';
  company_code?: string;
  limit?: number;
}

export async function listSubscriptionInvoices(
  params?: ListInvoicesParams,
  customDb?: any
): Promise<SubscriptionInvoiceDoc[]> {
  const db = customDb || adminDb;
  let q: any = db.collection('SubscriptionInvoices');

  if (params?.status && params.status !== 'ALL') {
    q = q.where('status', '==', params.status);
  }
  if (params?.company_code) {
    q = q.where('company_code', '==', params.company_code);
  }

  const limit = params?.limit && params.limit > 0 ? Math.min(params.limit, 100) : 50;
  q = q.limit(limit);

  const snapshot = await q.get();
  const list: SubscriptionInvoiceDoc[] = snapshot.docs.map((doc: any) => doc.data());
  return list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

export async function requestBuyerBizInfo(
  payment_id: string,
  actor = 'ADMIN',
  customDb?: any
): Promise<boolean> {
  const db = customDb || adminDb;
  const ref = db.collection('SubscriptionInvoices').doc(payment_id);
  const snap = await ref.get();
  if (!snap.exists) return false;

  const now = new Date().toISOString();
  const data = snap.data();
  const history = data.history || [];

  await ref.set(
    {
      history: [
        ...history,
        {
          timestamp: now,
          action: 'BIZINFO_REQUESTED',
          actor,
          note: '고객사에 사업자등록정보 등록 요청 알림 발송',
        },
      ],
      updated_at: now,
    },
    { merge: true }
  );
  return true;
}
