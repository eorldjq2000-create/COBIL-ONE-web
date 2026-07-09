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
      return NextResponse.json({ error: '결제 권한이 없습니다.' }, { status: 403 });
    }

    // 1. 요금제 설정 정보 가져오기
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
      if (plan === "BASIC" || plan === "COMPANY_5") price = pricingConfig.monthlyBasic;
      if (plan === "PRO" || plan === "COMPANY_10") price = pricingConfig.monthlyPro;
      if (plan === "PREMIUM" || plan === "COMPANY_15" || plan === "COMPANY_UNLIMITED") price = pricingConfig.monthlyPremium;
      
      if (pricingConfig.salePercentage > 0) {
        price = price * (1 - pricingConfig.salePercentage / 100);
      }
      return price;
    };

    // 2. 현재 사용자(회사) 정보 가져오기
    const companyRef = getAdminDb().collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();

    if (!companySnap.exists) {
      return NextResponse.json({ error: '회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = companySnap.data();
    const currentPlanType = companyData?.planType || 'FREE';
    const endDateTimestamp = companyData?.subscription_end_date;
    
    const targetPrice = getPlanPrice(targetPlanType);
    
    if (currentPlanType === 'FREE' || !endDateTimestamp || !companyData?.billingKey || !companyData?.auto_renew) {
      // 무료 요금제거나 빌링키가 없으면 차감액 0, 전액 결제
      return NextResponse.json({ 
        currentPlanType,
        targetPlanType,
        targetPrice,
        creditAmount: 0,
        finalAmount: targetPrice
      });
    }

    const currentPrice = getPlanPrice(currentPlanType);
    const endDate = endDateTimestamp.toDate();
    const now = new Date();

    // 3. 일할 계산 (Proration)
    let creditAmount = 0;
    const diffTime = endDate.getTime() - now.getTime();
    
    if (diffTime > 0) {
      const diffDays = diffTime / (1000 * 60 * 60 * 24);
      // 하루 가치 계산 (한 달을 30일로 가정)
      const dailyValue = currentPrice / 30;
      creditAmount = Math.floor(dailyValue * diffDays);
    }

    if (creditAmount > currentPrice) creditAmount = currentPrice; // 최대 할인 한도
    if (creditAmount < 0) creditAmount = 0;

    let finalAmount = targetPrice - creditAmount;
    if (finalAmount < 0) finalAmount = 0; // 최소 0원

    // 10원 단위 절사 (포트원 최소 결제 단위 등 고려)
    finalAmount = Math.floor(finalAmount / 10) * 10;
    creditAmount = targetPrice - finalAmount;

    return NextResponse.json({
      currentPlanType,
      targetPlanType,
      targetPrice,
      creditAmount,
      finalAmount
    });

  } catch (error: any) {
    console.error('Upgrade Calculate Exception:', error);
    return NextResponse.json({ error: '계산 중 서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
