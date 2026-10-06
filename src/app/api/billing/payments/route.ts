import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { getAdminDb } from '@/lib/firebase-admin';
import { getRefundWindowEnd } from '@/lib/billing/refundEligibility';

export async function GET(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData || !auth.uid) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
  if (!isBillingOwner(auth.uid, auth.userData)) return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });

  const db = getAdminDb();
  const company_code = auth.userData.company_code || auth.uid;

  const snap = await db.collection('payments')
    .where('company_code', '==', company_code)
    .orderBy('created_at', 'desc')
    .limit(100)
    .get();

  const reqSnap = await db.collection('SubscriptionRefundRequests')
    .where('company_code', '==', company_code)
    .get();
  
  const requestMap = new Map<string, any>();
  for (const d of reqSnap.docs) {
    requestMap.set(d.id, d.data());
  }

  const payments = snap.docs.map(d => {
    const data = d.data();
    const paidAt = data.paid_at ? (data.paid_at.toDate?.() || new Date(data.paid_at)) : (data.created_at?.toDate?.() || new Date(data.created_at));
    const periodStart = data.period_start ? (data.period_start.toDate?.() || new Date(data.period_start)) : paidAt;
    const from = new Date(Math.max(paidAt.getTime(), periodStart.getTime()));
    
    // Remove portone_data and raw_pg_response to hide secrets
    const { portone_data, raw_pg_response, ...safeData } = data;
    
    return {
      id: d.id,
      ...safeData,
      refundable_until: getRefundWindowEnd(from),
      refund_request: requestMap.get(d.id) || null
    };
  });

  return NextResponse.json({ payments });
}
