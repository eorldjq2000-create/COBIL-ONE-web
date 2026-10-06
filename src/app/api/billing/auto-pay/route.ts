import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { isAutoPayReady } from '@/lib/billing/autoPayFlag';
import { getAdminDb } from '@/lib/firebase-admin';
import { calculateExpectedRenewalAmount } from '@/lib/billing/monthlyPrice';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    if (!(await isAutoPayReady())) {
      return NextResponse.json({ error: 'SERVICE_UNAVAILABLE', message: '자동결제 기능이 비활성화되어 있습니다.' }, { status: 503 });
    }

    const { uid, userData } = authResult;
    if (!isBillingOwner(uid, userData)) {
      return NextResponse.json({ error: 'FORBIDDEN', message: '자동결제 조회 권한이 없습니다.' }, { status: 403 });
    }

    const company_code = userData.company_code || uid;
    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(company_code);
    const pricingRef = db.collection('SystemConfig').doc('Pricing');
    const privateBillingRef = companyRef.collection('Private').doc('billing');

    const [companySnap, pricingSnap, privateBillingSnap] = await Promise.all([
      companyRef.get(),
      pricingRef.get(),
      privateBillingRef.get(),
    ]);

    const companyData = companySnap.data() || {};
    const pricingCfg = pricingSnap.data() || {};
    const billing = companyData.billing || {};
    const privateBilling = privateBillingSnap.data() || {};

    const currentMonthlyPrice = calculateExpectedRenewalAmount(companyData, pricingCfg);
    const hasActiveBillingKey = Boolean(privateBillingSnap.exists && privateBilling.status === 'ACTIVE');

    return NextResponse.json({
      auto_pay: Boolean(billing.auto_pay),
      status: billing.status || 'ENDED',
      card_label: billing.card_label || null,
      next_charge_on: billing.next_charge_on || null,
      locked_amount: billing.locked_amount ?? null,
      current_monthly_price: currentMonthlyPrice,
      has_active_billing_key: hasActiveBillingKey,
      end_reason: billing.end_reason || null,
    }, { status: 200 });
  } catch (err: unknown) {
    console.error('GET /api/billing/auto-pay error:', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR', message: '자동결제 정보 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
