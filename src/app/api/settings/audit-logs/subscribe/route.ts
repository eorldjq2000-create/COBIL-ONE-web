import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { readTokenState, writeConsume } from '@/services/tokens/tokenLedger';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc, role } = authResult.userData;
    if (!cc) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const uid = authResult.uid;
    
    // 권한 통제: 대표(master) 또는 관리자만 구독을 갱신할 수 있음
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
    }

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(cc);
    const settingsRef = db.collection('SystemSettings').doc('PricingConfig');
    
    const result = await db.runTransaction(async (transaction) => {
      // 1. 읽기 작업 (설정 문서 get 은 readTokenState 전에)
      const settingsDoc = await transaction.get(settingsRef);
      const settingsData = settingsDoc.exists ? settingsDoc.data() : null;
      const subscriptionCost = settingsData?.auditLogSubscriptionCost ?? 100;

      if (typeof subscriptionCost !== 'number' || !Number.isInteger(subscriptionCost) || subscriptionCost <= 0) {
        const err = new Error('INVALID_SUBSCRIPTION_COST');
        (err as any).code = 'INVALID_SUBSCRIPTION_COST';
        throw err;
      }

      const tokenState = await readTokenState(transaction, db, cc);
      const currentCoins = tokenState.balance;

      // 2. 코인 잔액 체크
      if (currentCoins < subscriptionCost) {
        throw new Error(`AI 코인이 부족합니다. (필요: ${subscriptionCost}코인, 보유: ${currentCoins}코인)`);
      }

      // 3. 만료일 계산
      const companyData = tokenState.companyData || {};
      const now = new Date();
      let currentExpiry = companyData.audit_logs_expiry?.toDate ? companyData.audit_logs_expiry.toDate() : null;
      
      // 만료일이 과거이거나 없는 경우 오늘 기준으로 30일 연장, 아직 만료 안된 경우 기존 만료일에서 30일 연장
      if (!currentExpiry || currentExpiry < now) {
        currentExpiry = now;
      }
      
      const newExpiry = new Date(currentExpiry);
      newExpiry.setDate(newExpiry.getDate() + 30);

      // 4. 쓰기 작업 (원자적)
      transaction.update(companyRef, {
        audit_logs_expiry: newExpiry,
      });

      writeConsume(transaction, db, tokenState, {
        amount: subscriptionCost,
        type: 'AUDIT_LOG_SUBSCRIPTION',
        description: '보안 감사 로그 30일 구독',
        uid: uid,
      });

      return { success: true, newExpiry, deducted: subscriptionCost };
    });

    return NextResponse.json(result);

  } catch (error: any) {
    console.error('Audit log subscribe error:', error);
    if (error.code === 'INVALID_SUBSCRIPTION_COST' || error.message === 'INVALID_SUBSCRIPTION_COST') {
      return NextResponse.json({ error: 'INVALID_SUBSCRIPTION_COST' }, { status: 400 });
    }
    // 잔액 부족 등 클라이언트 에러는 400
    if (error.message?.includes('AI 코인이 부족') || error.code === 'INSUFFICIENT_TOKENS') {
      return NextResponse.json({ error: error.message || 'AI 코인이 부족합니다.' }, { status: 400 });
    }
    return apiError(error, '보안 감사 로그 구독 중 서버 오류가 발생했습니다.', 500);
  }
}
