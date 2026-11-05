import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { getAdminDb } from '@/lib/firebase-admin';
import { cancelSubscriptionRefundRequest } from '@/services/billing/subscriptionRefundRequest';

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ paymentId: string }> | { paymentId: string } }) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData || !auth.uid) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
  if (!isBillingOwner(auth.uid, auth.userData)) return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });

  const { paymentId } = await params;
  const db = getAdminDb();
  try {
    await cancelSubscriptionRefundRequest(db, auth.userData.company_code || auth.uid, auth.uid, paymentId);
    return NextResponse.json({ success: true });
  } catch (e: any) {
    if (e.status) return NextResponse.json({ error: e.code }, { status: e.status });
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
