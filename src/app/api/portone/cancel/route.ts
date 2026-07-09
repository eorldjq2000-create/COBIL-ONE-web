import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  console.log('--- CANCEL ROUTE ACCESSED ---');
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

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. Firestore에서 회사 정보 및 빌링키 조회
    const companyRef = getAdminDb().collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();

    if (!companySnap.exists) {
      return NextResponse.json({ error: '해당 회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = companySnap.data();
    const billingKey = companyData?.billingKey;

    if (!billingKey || !companyData?.auto_renew) {
      return NextResponse.json({ error: '구독 중인 정기결제가 없습니다.' }, { status: 400 });
    }

    // 2. 포트원 예약된 결제 스케줄 취소 (빌링키 자체는 유지하여 재구독 가능하게 함)
    try {
      const scheduleFetchRes = await fetch(`https://api.portone.io/payment-schedules?billingKey=${billingKey}`, {
        headers: { 'Authorization': `PortOne ${portoneSecret}` }
      });
      if (scheduleFetchRes.ok) {
        const scheduleData = await scheduleFetchRes.json();
        const scheduleIds = (scheduleData.items || []).map((item: any) => item.scheduleId || item.id);
        if (scheduleIds.length > 0) {
          const deleteRes = await fetch(`https://api.portone.io/payment-schedules`, {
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
          
          if (!deleteRes.ok) {
            const errorData = await deleteRes.json().catch(() => null);
            console.error('PortOne Schedule Delete Error:', errorData);
            return NextResponse.json({ error: '예약된 결제 취소에 실패했습니다. 고객센터에 문의해주세요.' }, { status: 400 });
          }
        }
      }
    } catch (err) {
      console.error('Failed to revoke schedules:', err);
      return NextResponse.json({ error: '결제 스케줄 취소 중 오류가 발생했습니다.' }, { status: 500 });
    }

    // 3. Firestore 상태 업데이트 (자동 연장 해제, 빌링키는 유지, 상태는 해지됨으로 변경)
    const now = new Date();
    await getAdminDb().runTransaction(async (transaction) => {
      const uRef = getAdminDb().collection('Users').doc(uid);
      
      transaction.update(companyRef, {
        auto_renew: false,
        subscriptionStatus: "CANCELED",
        updatedAt: now
      });

      transaction.update(uRef, {
        auto_renew: false,
        subscriptionStatus: "CANCELED",
        subscription_status: "canceled",
        updatedAt: now
      });
    });

    return NextResponse.json({ message: '구독 해지가 성공적으로 완료되었습니다. 다음 달부터 결제되지 않습니다.' });

  } catch (error: any) {
    console.error('Cancellation Exception:', error);
    return NextResponse.json({ error: '서버 오류로 인해 구독 해지에 실패했습니다.' }, { status: 500 });
  }
}
