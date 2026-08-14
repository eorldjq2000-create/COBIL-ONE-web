import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    
    const { uid: authUid, userData } = authResult;
    const { company_code, uid, targetPlanType } = await request.json();

    if (!company_code || !uid || !targetPlanType) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    if (authUid !== uid || userData?.company_code !== company_code || userData?.role !== 'master') {
      return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. Firestore에서 회사 정보 조회 및 빌링키 확인
    const companyRef = getAdminDb().collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();

    if (!companySnap.exists) {
      return NextResponse.json({ error: '해당 회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = companySnap.data();
    const billingKey = companyData?.billingKey;
    const oldNextPaymentId = companyData?.next_payment_id;

    if (!billingKey) {
      return NextResponse.json({ error: '등록된 결제 수단(빌링키)이 없습니다. 결제 수단을 다시 등록해주세요.' }, { status: 400 });
    }

    // 서버 측 결제금액 재계산 (calculate/route.ts와 동일한 로직 — body의 finalAmount는 신뢰하지 않음)
    const pricingRef = getAdminDb().collection('SystemConfig').doc('Pricing');
    const pricingSnap = await pricingRef.get();

    let pricingConfig = {
      monthlyBasic: 25000,
      monthlyPro: 40000,
      monthlyPremium: 80000,
      salePercentage: 0
    };

    if (pricingSnap.exists) {
      pricingConfig = { ...pricingConfig, ...pricingSnap.data() };
    }

    const getPlanPrice = (plan: string) => {
      let price = 0;
      if (plan === 'BASIC' || plan === 'COMPANY_5') price = pricingConfig.monthlyBasic;
      if (plan === 'PRO' || plan === 'COMPANY_10') price = pricingConfig.monthlyPro;
      if (plan === 'PREMIUM' || plan === 'COMPANY_15' || plan === 'COMPANY_UNLIMITED') price = pricingConfig.monthlyPremium;

      if (pricingConfig.salePercentage > 0) {
        price = price * (1 - pricingConfig.salePercentage / 100);
      }
      return price;
    };

    const currentPlanType = companyData?.planType || 'FREE';
    const endDateTimestamp = companyData?.subscription_end_date;
    const targetPrice = getPlanPrice(targetPlanType);

    let finalAmount: number;

    if (currentPlanType === 'FREE' || !endDateTimestamp || !billingKey) {
      // 무료 요금제거나 구독 만료일이 없으면 전액 결제
      finalAmount = targetPrice;
    } else {
      const currentPrice = getPlanPrice(currentPlanType);
      const endDate = endDateTimestamp.toDate();
      const now = new Date();

      // 일할 계산 (Proration) — calculate/route.ts와 동일
      let creditAmount = 0;
      const diffTime = endDate.getTime() - now.getTime();

      if (diffTime > 0) {
        const diffDays = diffTime / (1000 * 60 * 60 * 24);
        const dailyValue = currentPrice / 30;
        creditAmount = Math.floor(dailyValue * diffDays);
      }

      if (creditAmount > currentPrice) creditAmount = currentPrice;
      if (creditAmount < 0) creditAmount = 0;

      finalAmount = targetPrice - creditAmount;
      if (finalAmount < 0) finalAmount = 0;

      // 10원 단위 절사 (calculate/route.ts와 동일)
      finalAmount = Math.floor(finalAmount / 10) * 10;
    }

    const newPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_upgrade`;

    // 2. 포트원 단건 결제(즉시 결제) 호출
    if (finalAmount > 0) {
      const paymentResponse = await fetch(`https://api.portone.io/payments/${newPaymentId}/billing-key`, {
        method: 'POST',
        headers: {
          'Authorization': `PortOne ${portoneSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          billingKey: billingKey,
          orderName: `코빌원 ${targetPlanType} 즉시 업그레이드`,
          amount: { total: finalAmount },
          currency: 'KRW',
          customer: { id: uid }
        })
      });

      if (!paymentResponse.ok) {
        const errorData = await paymentResponse.json();
        console.error('PortOne Upgrade Payment Error:', errorData);
        return NextResponse.json({ error: `결제 실패: ${errorData.message || '알 수 없는 오류'}` }, { status: 400 });
      }
      
      const paymentData = await paymentResponse.json();
      const actualPayment = paymentData.payment || paymentData;
      
      const isSuccess = actualPayment.status === 'PAID' || !!actualPayment.paidAt || !!actualPayment.pgTxId;
      if (!isSuccess) {
        const failureReason = actualPayment.failure?.message || actualPayment.failure?.reason || '승인 거절';
        return NextResponse.json({ error: `결제 승인 실패: ${failureReason}` }, { status: 400 });
      }
    }

    // 3. 기존 예약 스케줄 폐기 (포트원 API로 해당 빌링키의 예약 내역 조회 후 삭제)
    try {
      const scheduleFetchRes = await fetch(`https://api.portone.io/payment-schedules?billingKey=${billingKey}`, {
        headers: { 'Authorization': `PortOne ${portoneSecret}` }
      });
      if (scheduleFetchRes.ok) {
        const scheduleData = await scheduleFetchRes.json();
        const scheduleIds = (scheduleData.items || []).map((item: any) => item.scheduleId || item.id); // V2 스펙에 따라 다를 수 있음
        if (scheduleIds.length > 0) {
          await fetch(`https://api.portone.io/payment-schedules`, {
            method: 'DELETE',
            headers: {
              'Authorization': `PortOne ${portoneSecret}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              billingKey: billingKey,
              scheduleIds: scheduleIds
            })
          });
        }
      }
    } catch (scheduleError) {
      console.error('Failed to revoke old schedules:', scheduleError);
      // 기존 스케줄 폐기 실패해도 이미 결제 성공했으니 무시하고 진행
    }

    // 4. 오늘 기준 한 달 뒤 새로운 예약 스케줄 세팅
    const now = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + 1);
    
    // 타겟 요금제 매핑
    let newPlanType = targetPlanType;
    if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5';
    if (newPlanType === 'PRO') newPlanType = 'COMPANY_10';
    if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15';
    
    let selectedPlan = 1;
    if (newPlanType === 'COMPANY_5') selectedPlan = 5;
    if (newPlanType === 'COMPANY_10') selectedPlan = 10;
    if (newPlanType === 'COMPANY_15') selectedPlan = 15;

    // 타겟 요금제의 정가 가져오기 (예약용) — 위에서 이미 조회한 getPlanPrice 재사용
    const monthlyPrice = getPlanPrice(targetPlanType);

    const nextPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_renew`;
    try {
      await fetch(`https://api.portone.io/payments/${nextPaymentId}/schedule`, {
        method: 'POST',
        headers: {
          'Authorization': `PortOne ${portoneSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          payment: {
            billingKey: billingKey,
            orderName: `코빌원 ${newPlanType} 월간 정기구독 (자동연장)`,
            amount: { total: monthlyPrice },
            currency: 'KRW',
            customer: { id: uid }
          },
          timeToPay: endDate.toISOString()
        })
      });
    } catch (err) {
      console.error('Failed to schedule next payment in upgrade:', err);
    }

    // 5. DB 상태 업데이트 (트랜잭션)
    await getAdminDb().runTransaction(async (transaction) => {
      const cRef = getAdminDb().collection('Companies').doc(company_code);
      const uRef = getAdminDb().collection('Users').doc(uid);
      const paymentRef = getAdminDb().collection('payments').doc(newPaymentId);
      
      transaction.update(cRef, { 
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_end_date: endDate,
        billingCycle: 'MONTHLY',
        auto_renew: true,
        next_payment_id: nextPaymentId,
        scheduledPlan: null, // 기존 다운그레이드 예약 취소
        updated_at: now
      });

      transaction.update(uRef, {
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_status: "active",
        subscription_end_date: endDate,
        billingCycle: 'MONTHLY',
        auto_renew: true,
        updated_at: now
      });

      if (finalAmount > 0) {
        transaction.set(paymentRef, {
          payment_id: newPaymentId,
          order_id: newPaymentId,
          user_id: uid,
          uid: uid,
          company_code: company_code,
          amount: finalAmount,
          plan_type: newPlanType,
          billing_cycle: 'MONTHLY',
          status: "success",
          provider: "portone_v2_upgrade",
          created_at: now
        });
      }
    });

    return NextResponse.json({ message: '업그레이드가 성공적으로 완료되었습니다.' });

  } catch (error: any) {
    console.error('Upgrade Exception:', error);
    return NextResponse.json({ error: '서버 오류로 인해 업그레이드에 실패했습니다.' }, { status: 500 });
  }
}
