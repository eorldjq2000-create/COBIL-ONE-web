import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { PricingConfigData } from '@/types/payment';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    
    const { uid: authUid, userData } = authResult;
    const { company_code, uid } = await request.json();

    if (!company_code || !uid) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    if (authUid !== uid || userData?.company_code !== company_code || userData?.role !== 'master') {
      return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }

    // 1. Firestore에서 회사 정보 조회
    const companyRef = getAdminDb().collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();

    if (!companySnap.exists) {
      return NextResponse.json({ error: '해당 회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = companySnap.data();
    const billingKey = companyData?.billingKey;
    const planType = companyData?.planType;
    const endDateTimestamp = companyData?.subscription_end_date;

    if (!endDateTimestamp) {
      return NextResponse.json({ error: '재구독을 위한 정보(빌링키 또는 만료일)가 부족합니다.' }, { status: 400 });
    }

    const endDate = typeof endDateTimestamp?.toDate === 'function'
      ? endDateTimestamp.toDate()
      : (endDateTimestamp instanceof Date ? endDateTimestamp : new Date(endDateTimestamp));
    const now = new Date();

    if (endDate < now) {
      return NextResponse.json({ error: '구독이 이미 완전히 만료되었습니다. 요금제를 새로 결제해주세요.' }, { status: 400 });
    }

    // billingKey 없는 경우 (단건 결제 해지 예약 철회)
    if (!billingKey) {
      const userRef = getAdminDb().collection('Users').doc(uid);
      const updateData = {
        auto_renew: true,
        cancel_requested_at: FieldValue.delete(),
        cancel_reason: FieldValue.delete(),
      };

      await companyRef.update(updateData);
      await userRef.update(updateData);

      return NextResponse.json({ success: true, message: '해지 예약이 철회되었습니다.' });
    }

    // billingKey 있는 경우 (기존 빌링키 정기결제 연장 경로)
    if (!planType) {
      return NextResponse.json({ error: '재구독을 위한 정보(빌링키 또는 만료일)가 부족합니다.' }, { status: 400 });
    }

    // 이미 자동 연장 중인지 확인
    if (companyData.auto_renew === true && companyData.subscriptionStatus === 'ACTIVE') {
      return NextResponse.json({ error: '이미 정상적으로 구독(자동 연장) 중입니다.' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 2. 타겟 요금제의 정가 가져오기 (예약용)
    const pricingRef = getAdminDb().collection('SystemConfig').doc('Pricing');
    const pricingSnap = await pricingRef.get();
    let monthlyPrice = 80000;
    if (pricingSnap.exists) {
      const pData = pricingSnap.data() as PricingConfigData | undefined;
      if (planType === 'COMPANY_5' || planType === 'BASIC') monthlyPrice = pData?.monthlyBasic || 25000;
      if (planType === 'COMPANY_10' || planType === 'PRO') monthlyPrice = pData?.monthlyPro || 40000;
      if (planType === 'COMPANY_15' || planType === 'PREMIUM' || planType === 'COMPANY_UNLIMITED') monthlyPrice = pData?.monthlyPremium || 80000;
      if (pData?.salePercentage && pData.salePercentage > 0) {
        monthlyPrice = monthlyPrice * (1 - pData.salePercentage / 100);
      }
    }

    // 3. 포트원에 결제 스케줄 재생성 (만료일에 결제되도록)
    const nextPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_resume`;
    const scheduleResponse = await fetchWithTimeout(`https://api.portone.io/payments/${nextPaymentId}/schedule`, {
      method: 'POST',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        payment: {
          billingKey: billingKey,
          orderName: `코빌원 ${planType} 월간 정기구독 (재구독 연장)`,
          amount: { total: monthlyPrice },
          currency: 'KRW',
          customer: { id: uid }
        },
        timeToPay: endDate.toISOString()
      })
    }, 10000);

    if (!scheduleResponse.ok) {
      const errorData = await scheduleResponse.json();
      console.error('PortOne Resume Schedule Error:', errorData);
      return NextResponse.json({ error: `결제 예약 복구 실패: ${errorData.message || '알 수 없는 오류'}` }, { status: 400 });
    }

    // 4. DB 상태 복구 (auto_renew: true, subscriptionStatus: ACTIVE)
    await getAdminDb().runTransaction(async (transaction) => {
      const cRef = getAdminDb().collection('Companies').doc(company_code);
      const uRef = getAdminDb().collection('Users').doc(uid);
      
      transaction.update(cRef, { 
        subscriptionStatus: "ACTIVE",
        auto_renew: true,
        next_payment_id: nextPaymentId,
        updated_at: now
      });

      transaction.update(uRef, {
        subscriptionStatus: "ACTIVE",
        subscription_status: "active",
        auto_renew: true,
        updated_at: now
      });
    });

    return NextResponse.json({ message: '구독 해지가 철회되고 정상적으로 재구독 처리되었습니다.' });

  } catch (error: any) {
    return apiError(error);
  }
}
