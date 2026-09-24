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

    const isMaster = authResult.userData.role === 'master';
    const customPermissions = authResult.userData.custom_permissions as Record<string, boolean> | undefined;
    const canWriteFinance = customPermissions?.canWriteFinance === true;
    if (!isMaster && !canWriteFinance) {
      return NextResponse.json(
        { error: '권한이 없습니다. (대표 또는 canWriteFinance 필요)' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawCount = body?.count;

    if (
      typeof rawCount !== 'number' ||
      !Number.isInteger(rawCount) ||
      rawCount < 1 ||
      rawCount > 100
    ) {
      return NextResponse.json(
        { error: 'count는 1 이상 100 이하의 정수여야 합니다.' },
        { status: 400 }
      );
    }
    const count = rawCount;
    let discountRate = 0;
    if (count >= 100) discountRate = 0.3;
    else if (count >= 50) discountRate = 0.2;
    else if (count >= 10) discountRate = 0.1;

    const baseCoins = Number(count) * 100;
    const requiredCoins = Math.round(baseCoins * (1 - discountRate));

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(user_company_code);

    // Atomically check & deduct coins, add transaction log, and increment credits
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
        journal_extension_credits: FieldValue.increment(count),
      });

      const coinLogRef = adminDb.collection('CoinTransactions').doc();
      t.set(coinLogRef, {
        // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음), 변경 시 별도 데이터 마이그레이션 필요
        companyCode: user_company_code,
        amount: -requiredCoins,
        type: 'JOURNAL_EXTENSION',
        status: 'COMPLETED',
        description: `전표 보관연장권 ${count}건 구매`,
        uid: authResult.uid,
        created_at: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({
      success: true,
      deductedCoins: requiredCoins,
      message: `전표 ${count}건의 보관 기한이 연장되었습니다. (${requiredCoins} 코인 차감 완료)`,
    });
  } catch (error: any) {
    console.error('Journal extend API error:', error);
    if (error.message === 'INSUFFICIENT_COINS') {
      return NextResponse.json({ error: '보관 기한 연장을 위한 잔여 코인이 부족합니다. (100코인 필요)' }, { status: 402 });
    }
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
