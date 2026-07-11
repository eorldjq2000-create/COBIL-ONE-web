import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export async function POST(request: Request) {
  try {
    const { paymentId, amount, reason, modId, companyCode, uid } = await request.json();

    if (!paymentId || !amount) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      return NextResponse.json({ error: 'PortOne Secret not configured' }, { status: 500 });
    }

    // 1. 포트원 결제 취소 API 호출
    const response = await fetch(`https://api.portone.io/payments/${paymentId}/cancel`, {
      method: 'POST',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amount,
        reason: reason || '구독 중도 해지 (사용일수 및 위약금 차감)',
        requester: 'customer'
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('PortOne Cancel Failed:', data);
      return NextResponse.json({ error: 'Payment cancel failed', details: data }, { status: response.status });
    }

    // 2. Firestore 상태 업데이트 (해지된 모듈 권한 회수)
    const companyRef = getAdminDb().collection('Companies').doc(companyCode);
    const userRef = getAdminDb().collection('Users').doc(uid);
    
    // 이 모듈을 완전히 EXPIRED로 처리
    const updateData = {
      [`activeModules.${modId}.status`]: 'EXPIRED',
      [`activeModules.${modId}.cancelledAt`]: new Date(),
      [`activeModules.${modId}.refundAmount`]: amount
    };

    await companyRef.update(updateData);
    await userRef.update(updateData);

    return NextResponse.json({ success: true, message: 'Successfully cancelled and refunded', data }, { status: 200 });

  } catch (error: any) {
    console.error('Cancel Processing Exception:', error);
    return NextResponse.json({ error: 'Internal Server Error', message: error.message }, { status: 500 });
  }
}
