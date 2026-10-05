import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { FieldValue } from 'firebase-admin/firestore';
import { readTokenState, writeConsume } from '@/services/tokens/tokenLedger';
import { qmsDenied } from '@/lib/qms/qmsPermission';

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

    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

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
      const tokenState = await readTokenState(t, adminDb, user_company_code);
      if (tokenState.balance < requiredCoins) {
        throw new Error('INSUFFICIENT_COINS');
      }

      t.update(companyRef, {
        qms_attachment_extension_credits: FieldValue.increment(count),
      });

      writeConsume(t, adminDb, tokenState, {
        amount: requiredCoins,
        type: 'QMS_ATTACHMENT_EXTENSION',
        description: `QMS 첨부파일 보관연장권 ${count}건 구매`,
        uid: authResult.uid,
      });
    });

    return NextResponse.json({
      success: true,
      deductedCoins: requiredCoins,
      message: `QMS 첨부파일 ${count}건의 보관 기한이 연장되었습니다. (${requiredCoins} 코인 차감 완료)`,
    });
  } catch (error: any) {
    console.error('QMS attachment extend API error:', error);
    if (error.code === 'INSUFFICIENT_TOKENS' || error.message === 'INSUFFICIENT_COINS') {
      return NextResponse.json({ error: '보관 기한 연장을 위한 잔여 코인이 부족합니다. (100코인 필요)' }, { status: 402 });
    }
    return apiError(error, 'QMS 첨부파일 연장 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
