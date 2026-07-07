import { NextResponse } from 'next/server';
import { adminDb as db } from '@/lib/firebase-admin'; // Using admin SDK for backend

export async function POST(request: Request) {
  try {
    const { paymentId } = await request.json();

    if (!paymentId) {
      return NextResponse.json({ error: '결제 ID가 없습니다.' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set in environment variables');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. 포트원 결제 단건 조회 API 호출
    const response = await fetch(`https://api.portone.io/payments/${paymentId}`, {
      method: 'GET',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('PortOne Verify Error:', errorData);
      return NextResponse.json({ error: '결제 검증에 실패했습니다.' }, { status: 400 });
    }

    const paymentData = await response.json();
    
    // 2. 결제 상태 확인
    if (paymentData.status !== 'PAID') {
      return NextResponse.json({ error: '결제가 완료되지 않았습니다.' }, { status: 400 });
    }

    const amountPaid = paymentData.amount.total;

    // 3. Firestore PendingPayments 조회 및 금액 비교
    const pendingRef = db.collection('PendingPayments').doc(paymentId);
    const pendingSnap = await pendingRef.get();

    if (!pendingSnap.exists) {
      return NextResponse.json({ error: '해당 결제 요청 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const pendingData = pendingSnap.data();

    if (pendingData?.status === 'SUCCESS') {
      return NextResponse.json({ message: '이미 처리된 결제입니다.' });
    }

    if (pendingData?.amount !== amountPaid) {
      console.error(`Amount mismatch: expected ${pendingData?.amount}, got ${amountPaid}`);
      return NextResponse.json({ error: '결제 금액이 일치하지 않습니다. 위변조가 의심됩니다.' }, { status: 400 });
    }

    const { company_code, planType } = pendingData as any;

    // 4. Firestore 상태 업데이트 (트랜잭션)
    await db.runTransaction(async (transaction) => {
      const pRef = db.collection('PendingPayments').doc(paymentId);
      const cRef = db.collection('Companies').doc(company_code);
      
      const pDoc = await transaction.get(pRef);
      if (pDoc.data()?.status === 'SUCCESS') {
        throw new Error('Already processed');
      }

      // PendingPayments 상태 변경
      transaction.update(pRef, { status: 'SUCCESS', verifiedAt: new Date() });

      // Companies 요금제 업데이트
      transaction.update(cRef, { planType: planType });
    });

    return NextResponse.json({ message: '결제 검증 및 요금제 적용 완료' });

  } catch (error: any) {
    console.error('Payment Verification Exception:', error);
    if (error.message === 'Already processed') {
       return NextResponse.json({ message: '이미 처리된 결제입니다.' });
    }
    return NextResponse.json({ error: '서버 에러가 발생했습니다.' }, { status: 500 });
  }
}
