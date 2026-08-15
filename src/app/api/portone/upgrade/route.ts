import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { calculateUpgradeAmount } from './pricing';
import {
  executeImmediateUpgradePayment,
  revokeOldPortOneSchedules,
  schedulePortOneNextRenewal,
} from './portone-service';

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

    if (!billingKey) {
      return NextResponse.json({ error: '등록된 결제 수단(빌링키)이 없습니다. 결제 수단을 다시 등록해주세요.' }, { status: 400 });
    }

    // 서버 측 결제금액 재계산 (calculate/route.ts와 동일한 로직 — body의 finalAmount는 신뢰하지 않음)
    const { finalAmount, monthlyPrice } = await calculateUpgradeAmount(
      companyData,
      targetPlanType,
      billingKey
    );

    const newPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_upgrade`;

    // 2. 포트원 단건 결제(즉시 결제) 호출
    if (finalAmount > 0) {
      const paymentResult = await executeImmediateUpgradePayment({
        newPaymentId,
        billingKey,
        targetPlanType,
        finalAmount,
        uid,
        portoneSecret,
      });

      if (paymentResult.error) {
        return NextResponse.json({ error: paymentResult.error }, { status: 400 });
      }
    }

    // 3. 기존 예약 스케줄 폐기 (포트원 API로 해당 빌링키의 예약 내역 조회 후 삭제)
    await revokeOldPortOneSchedules(billingKey, portoneSecret);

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

    const nextPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_renew`;
    await schedulePortOneNextRenewal({
      nextPaymentId,
      billingKey,
      newPlanType,
      monthlyPrice,
      uid,
      endDate,
      portoneSecret,
    });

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
