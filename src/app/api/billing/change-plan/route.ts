import { NextResponse } from 'next/server';
import { adminDb as db } from '@/lib/firebase-admin';

const getAmount = (plan: string, annual: boolean) => {
  const monthlyBasic = 25000;
  const monthlyPro = 40000;
  const monthlyPremium = 80000;

  let baseMonthly = 0;
  if (plan === "BASIC" || plan === "COMPANY_5") baseMonthly = monthlyBasic;
  if (plan === "PRO" || plan === "COMPANY_10") baseMonthly = monthlyPro;
  if (plan === "PREMIUM" || plan === "COMPANY_15") baseMonthly = monthlyPremium;

  return annual ? baseMonthly * 12 * 0.8 : baseMonthly;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { company_code, uid, newPlan, newCycle } = body;

    if (!company_code || !uid || !newPlan || !newCycle) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    await db.runTransaction(async (transaction) => {
      const cRef = db.collection('Companies').doc(company_code);
      const uRef = db.collection('Users').doc(uid);
      
      const cDoc = await transaction.get(cRef);
      if (!cDoc.exists) throw new Error('Company not found');
      
      const cData = cDoc.data()!;
      const currentPlan = cData.planType || 'BASIC';
      const currentCycle = cData.billingCycle || 'MONTHLY';
      let currentCredits = cData.credits || 0;
      
      const endDate = cData.subscription_end_date ? cData.subscription_end_date.toDate() : new Date();
      const now = new Date();
      
      let remainingDays = 0;
      if (endDate > now) {
        remainingDays = Math.floor((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      }

      // 연간 -> 월간 변경 로직
      if (currentCycle === 'YEARLY' && newCycle === 'MONTHLY') {
        const annualPrice = getAmount(currentPlan, true);
        const remainingValue = Math.floor((annualPrice / 365) * remainingDays);
        
        currentCredits += remainingValue;
        
        const monthlyCost = getAmount(newPlan, false);
        
        if (currentCredits >= monthlyCost) {
          currentCredits -= monthlyCost;
          // 한 달 연장
          const newEndDate = new Date();
          newEndDate.setMonth(newEndDate.getMonth() + 1);
          
          let dbPlanType = newPlan;
          if (newPlan === 'BASIC') dbPlanType = 'COMPANY_5';
          if (newPlan === 'PRO') dbPlanType = 'COMPANY_10';
          if (newPlan === 'PREMIUM') dbPlanType = 'COMPANY_15';

          const updateData = {
            planType: dbPlanType,
            billingCycle: 'MONTHLY',
            credits: currentCredits,
            subscription_end_date: newEndDate,
            updatedAt: now
          };

          transaction.update(cRef, updateData);
          transaction.update(uRef, updateData);
        } else {
          throw new Error('INSUFFICIENT_CREDITS');
        }
      } else {
         throw new Error('현재 지원되지 않는 변경 방식입니다. (월간->연간은 결제가 필요합니다)');
      }
    });

    return NextResponse.json({ success: true, message: '요금제 주기가 성공적으로 변경되었습니다.' });

  } catch (error: any) {
    console.error('Plan Change Exception:', error);
    if (error.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json({ error: '잔여 크레딧이 부족하여 즉시 월간으로 전환할 수 없습니다.' }, { status: 400 });
    }
    return NextResponse.json({ error: `서버 내부 오류: ${error?.message || '알 수 없는 에러'}` }, { status: 500 });
  }
}
