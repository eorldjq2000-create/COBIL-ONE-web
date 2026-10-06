import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { calculateExpectedRenewalAmount } from '@/lib/billing/monthlyPrice';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';
import { kstDateStringAfterDays, toKstDate } from '@/lib/kst';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid: authUid, userData } = authResult;
    const body = await request.json().catch(() => ({}));
    const { company_code, uid, consent } = body || {};

    if (!company_code || !uid) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    if (authUid !== uid || (userData.company_code && userData.company_code !== company_code)) {
      return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }

    if (!isBillingOwner(authUid, userData)) {
      return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();

    if (!companySnap.exists) {
      return NextResponse.json({ error: '해당 회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = companySnap.data() || {};
    const endDateRaw = companyData.subscription_end_date;
    const endDate = toKstDate(endDateRaw);
    const now = new Date();

    if (!endDate || endDate < now) {
      return NextResponse.json({ error: '구독이 이미 완전히 만료되었습니다. 요금제를 새로 결제해주세요.' }, { status: 400 });
    }

    let hasActiveBillingKey = false;
    const privateBillingSnap = await companyRef.collection('Private').doc('billing').get();
    if (privateBillingSnap.exists) {
      const pData = privateBillingSnap.data();
      if (pData?.status === 'ACTIVE' && pData?.billing_key) {
        hasActiveBillingKey = true;
      }
    }

    const userRef = db.collection('Users').doc(uid);

    if (!hasActiveBillingKey) {
      // 빌링키 없는 단건 결제 해지 예약 철회 (기존 동작)
      const updateData = {
        auto_renew: true,
        cancel_requested_at: FieldValue.delete(),
        cancel_reason: FieldValue.delete(),
      };
      await companyRef.update(updateData);
      await userRef.update(updateData);

      return NextResponse.json({ success: true, message: '해지 예약이 철회되었습니다.' }, { status: 200 });
    }

    if (companyData.subscriptionStatus !== 'ACTIVE') {
      return NextResponse.json({ error: 'SUBSCRIPTION_NOT_ACTIVE' }, { status: 400 });
    }

    // 빌링키 있는 정기결제 재개: 동의 필수 (동의 없으면 400)
    if (!consent || consent.version !== BILLING_CONSENT_VERSION) {
      return NextResponse.json({ error: 'CONSENT_REQUIRED', message: '자동결제 재개를 위한 약관 동의가 필요합니다.' }, { status: 400 });
    }

    const pricingSnap = await db.collection('SystemConfig').doc('Pricing').get();
    const pricingCfg = pricingSnap.data() || {};
    const currentMonthlyPrice = calculateExpectedRenewalAmount(companyData, pricingCfg);
    const nextChargeOn = kstDateStringAfterDays(-1, endDate);

    const updateCompanyData: Record<string, any> = {
      auto_renew: true,
      cancel_requested_at: FieldValue.delete(),
      cancel_reason: FieldValue.delete(),
      'billing.auto_pay': true,
      'billing.status': 'ACTIVE',
      'billing.end_reason': FieldValue.delete(),
      'billing.locked_amount': currentMonthlyPrice,
      'billing.next_charge_on': nextChargeOn,
      'billing.consent_version': consent.version,
      'billing.consent_at': now.toISOString(),
      'billing.consent_uid': authUid,
      updated_at: now,
    };
    await companyRef.update(updateCompanyData);

    const updateUserData = {
      auto_renew: true,
      cancel_requested_at: FieldValue.delete(),
      cancel_reason: FieldValue.delete(),
      updated_at: now,
    };
    await userRef.update(updateUserData);

    return NextResponse.json({ ok: true, success: true, message: '자동결제가 정상적으로 재개되었습니다.' }, { status: 200 });
  } catch (err: unknown) {
    console.error('POST /api/portone/resume error:', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR', message: '구독 재개 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
