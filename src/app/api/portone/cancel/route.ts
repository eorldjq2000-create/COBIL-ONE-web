import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    if (!isBillingOwner(auth.uid, auth.userData)) {
      return NextResponse.json({ error: 'MASTER_ONLY', message: '마스터 권한이 필요합니다.' }, { status: 403 });
    }

    const company_code = auth.userData.company_code || auth.uid;
    const body = await request.json().catch(() => ({}));
    const reason = typeof body?.reason === 'string' ? body.reason.slice(0, 200) : '';

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();
    if (!companySnap.exists) {
      return NextResponse.json({ error: 'COMPANY_NOT_FOUND', message: '회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = companySnap.data() || {};
    const billing = companyData.billing || {};

    if (billing.auto_pay !== true && companyData.auto_renew !== true) {
      return NextResponse.json({ ok: true, alreadyCancelled: true }, { status: 200 });
    }

    // 포트원 예약 결제 삭제 호출 제거(PG 호출 0회). 키는 만료일까지 보관(재개용).
    const now = new Date();
    const companyUpdateData: Record<string, any> = {
      auto_renew: false,
      cancel_requested_at: FieldValue.serverTimestamp(),
      cancel_reason: reason,
      next_payment_id: FieldValue.delete(),
      'billing.auto_pay': false,
      'billing.status': 'ENDED',
      'billing.end_reason': 'CANCELLED',
      'billing.next_charge_on': FieldValue.delete(),
      updated_at: now,
    };
    await companyRef.update(companyUpdateData);

    const userRef = adminDb.collection('Users').doc(auth.uid);
    const userUpdateData: Record<string, any> = {
      auto_renew: false,
      cancel_requested_at: FieldValue.serverTimestamp(),
      cancel_reason: reason,
      next_payment_id: FieldValue.delete(),
      updated_at: now,
    };
    await userRef.update(userUpdateData);

    return NextResponse.json(
      { ok: true, message: 'Subscription auto-renew cancelled successfully' },
      { status: 200 }
    );
  } catch (err: unknown) {
    console.error('POST /api/portone/cancel error:', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR', message: '구독 해지 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
