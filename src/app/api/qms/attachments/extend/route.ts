import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const user_company_code = authResult.userData.company_code;
    if (!user_company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({ count: 1 }));
    const count = Number(body.count || 1);
    if (count <= 0) {
      return NextResponse.json({ error: '올바른 연장 수량을 입력하세요.' }, { status: 400 });
    }

    let discountRate = 0;
    if (count >= 100) discountRate = 0.3;
    else if (count >= 50) discountRate = 0.2;
    else if (count >= 10) discountRate = 0.1;

    const baseCoins = count * 100;
    const requiredCoins = Math.round(baseCoins * (1 - discountRate));

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(user_company_code);

    await adminDb.runTransaction(async (t) => {
      const companyDoc = await t.get(companyRef);
      if (!companyDoc.exists) {
        throw new Error('COMPANY_NOT_FOUND');
      }

      const currentCoins = companyDoc.data()?.ai_token_balance ?? 0;
      if (currentCoins < requiredCoins) {
        throw new Error('INSUFFICIENT_COINS');
      }

      t.update(companyRef, {
        ai_token_balance: FieldValue.increment(-requiredCoins),
        qms_attachment_extension_credits: FieldValue.increment(count),
      });

      const coinLogRef = adminDb.collection('CoinTransactions').doc();
      t.set(coinLogRef, {
        // eslint-disable-next-line no-restricted-syntax
        companyCode: user_company_code,
        amount: -requiredCoins,
        type: 'QMS_ATTACHMENT_EXTENSION',
        status: 'COMPLETED',
        description: `QMS 첨부파일 보관연장권 ${count}건 구매`,
        uid: authResult.uid,
        created_at: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({
      success: true,
      deductedCoins: requiredCoins,
      message: `QMS 첨부파일 ${count}건의 보관 기한이 연장되었습니다. (${requiredCoins} 코인 차감 완료)`,
    });
  } catch (error: any) {
    console.error('QMS attachment extend API error:', error);
    if (error.message === 'INSUFFICIENT_COINS') {
      return NextResponse.json({ error: '보관 기한 연장을 위한 잔여 코인이 부족합니다. (100코인 필요)' }, { status: 402 });
    }
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
