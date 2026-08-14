import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc, role } = authResult.userData;
    const uid = authResult.uid;
    
    // 권한 통제: 대표(master) 또는 관리자만 구독을 갱신할 수 있음
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
    }

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(cc);
    const settingsRef = db.collection('SystemSettings').doc('PricingConfig');
    
    const result = await db.runTransaction(async (transaction) => {
      // 1. 읽기 작업
      const companyDoc = await transaction.get(companyRef);
      const settingsDoc = await transaction.get(settingsRef);

      if (!companyDoc.exists) {
        throw new Error('회사 정보를 찾을 수 없습니다.');
      }

      const companyData = companyDoc.data() || {};
      const settingsData = settingsDoc.exists ? settingsDoc.data() : null;
      
      const currentCoins = companyData.ai_coins || 0;
      // 기본 비용 100 코인 (어드민 설정에서 오버라이드 가능)
      const subscriptionCost = settingsData?.auditLogSubscriptionCost || 100;

      // 2. 코인 잔액 체크
      if (currentCoins < subscriptionCost) {
        throw new Error(`AI 코인이 부족합니다. (필요: ${subscriptionCost}코인, 보유: ${currentCoins}코인)`);
      }

      // 3. 만료일 계산
      const now = new Date();
      let currentExpiry = companyData.audit_logs_expiry?.toDate ? companyData.audit_logs_expiry.toDate() : null;
      
      // 만료일이 과거이거나 없는 경우 오늘 기준으로 30일 연장, 아직 만료 안된 경우 기존 만료일에서 30일 연장
      if (!currentExpiry || currentExpiry < now) {
        currentExpiry = now;
      }
      
      const newExpiry = new Date(currentExpiry);
      newExpiry.setDate(newExpiry.getDate() + 30);

      // 4. 쓰기 작업 (원자적)
      // 4-1. 회사 코인 차감 및 구독 기간 갱신
      transaction.update(companyRef, {
        ai_coins: FieldValue.increment(-subscriptionCost),
        audit_logs_expiry: newExpiry
      });

      // 4-2. 코인 사용 내역 기록
      const transactionRef = db.collection('CoinTransactions').doc();
      transaction.set(transactionRef, {
        // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 컬렉션의 기존 Firestore 필드명 companyCode
        companyCode: cc,
        amount: -subscriptionCost,
        type: 'AUDIT_LOG_SUBSCRIPTION',
        description: '보안 감사 로그 30일 구독',
        status: 'COMPLETED',
        // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 컬렉션의 기존 Firestore 필드명 createdAt
        createdAt: FieldValue.serverTimestamp(),
        uid: uid
      });

      return { success: true, newExpiry, deducted: subscriptionCost };
    });

    return NextResponse.json(result);

  } catch (error: any) {
    console.error('Audit log subscribe error:', error);
    // 잔액 부족 등 클라이언트 에러는 400
    if (error.message.includes('AI 코인이 부족')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
