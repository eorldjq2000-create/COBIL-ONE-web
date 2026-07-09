import { NextResponse } from 'next/server';
import { adminDb as db } from '@/lib/firebase-admin';

export async function POST(request: Request) {
  try {
    const { company_code, uid } = await request.json();

    if (!company_code || !uid) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. Firestore에서 회사 정보 및 빌링키 조회
    const companyRef = db.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();

    if (!companySnap.exists) {
      return NextResponse.json({ error: '해당 회사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = companySnap.data();
    const billingKey = companyData?.billingKey;

    if (!billingKey || !companyData?.auto_renew) {
      return NextResponse.json({ error: '구독 중인 정기결제가 없습니다.' }, { status: 400 });
    }

    // 2. 포트원 빌링키 해지 API 호출 (해지 시 예약된 결제도 자동 취소됨)
    const revokeResponse = await fetch(`https://api.portone.io/billing-keys/${billingKey}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`
      }
    });

    if (!revokeResponse.ok && revokeResponse.status !== 404) {
      // 404는 이미 해지된 빌링키일 수 있으므로 무시하고 DB 업데이트를 진행함
      const errorData = await revokeResponse.json().catch(() => null);
      console.error('PortOne Billing Key Revoke Error:', errorData);
      return NextResponse.json({ error: '결제 수단 해지에 실패했습니다. 고객센터에 문의해주세요.' }, { status: 400 });
    }

    // 3. Firestore 상태 업데이트 (자동 연장 해제)
    const now = new Date();
    await db.runTransaction(async (transaction) => {
      const uRef = db.collection('Users').doc(uid);
      
      transaction.update(companyRef, {
        auto_renew: false,
        billingKey: null, // 해지된 빌링키는 삭제
        updatedAt: now
      });

      transaction.update(uRef, {
        auto_renew: false,
        updatedAt: now
      });
    });

    return NextResponse.json({ message: '구독 해지가 성공적으로 완료되었습니다. 다음 달부터 결제되지 않습니다.' });

  } catch (error: any) {
    console.error('Cancellation Exception:', error);
    return NextResponse.json({ error: '서버 오류로 인해 구독 해지에 실패했습니다.' }, { status: 500 });
  }
}
