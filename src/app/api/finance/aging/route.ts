import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';

// GET: AR Aging Data (매출채권 연령 분석) 및 대손충당금 결산 연산
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const db = getAdminDb();
    
    // 1. 일반 전표에서 차변에 외상매출금(Accounts Receivable)이 발생했지만 
    // 아직 대변(입금)으로 반제되지 않은 미수 채권들 조회 시뮬레이션
    // (실무에서는 전표를 전부 가져오지 않고 잔액이 있는 원장 테이블을 쿼리)
    const arSnap = await db.collection('Companies').doc(cc)
      .collection('AccountsReceivable').where('status', '==', 'PENDING').get();
    
    const now = new Date();
    
    let bucket30 = 0;
    let bucket60 = 0;
    let bucket90 = 0;
    let bucketOver = 0;

    arSnap.docs.forEach(doc => {
      const data = doc.data();
      const dueDate = data.due_date ? new Date(data.due_date) : new Date(data.created_at.toDate());
      const diffDays = Math.floor((now.getTime() - dueDate.getTime()) / (1000 * 3600 * 24));
      
      const balance = Number(data.balance || data.amount || 0);

      if (diffDays <= 30) bucket30 += balance;
      else if (diffDays <= 60) bucket60 += balance;
      else if (diffDays <= 90) bucket90 += balance;
      else bucketOver += balance;
    });

    // 2. 대손충당금 연산 로직 (Allowance for Bad Debt)
    // 경험 대손율 (예시)
    const rate30 = 0.01;
    const rate60 = 0.05;
    const rate90 = 0.20;
    const rateOver = 0.50;

    const targetAllowance = (bucket30 * rate30) + (bucket60 * rate60) + (bucket90 * rate90) + (bucketOver * rateOver);

    // 기존 대손충당금 잔액 조회 (간이)
    const allowanceDoc = await db.collection('Companies').doc(cc).collection('FinanceSettings').doc('AllowanceForBadDebt').get();
    const currentAllowance = allowanceDoc.exists ? (allowanceDoc.data()?.balance || 0) : 0;

    const allowanceAdjustment = targetAllowance - currentAllowance;

    // 3. 결산 분개 자동 발행 로직 (POST로 트리거 될 수도 있으나, 여기선 시뮬레이션 결과만 전달)
    
    return NextResponse.json({
      aging: {
        '0-30일': bucket30,
        '31-60일': bucket60,
        '61-90일': bucket90,
        '91일 이상': bucketOver
      },
      badDebtCalculation: {
        targetAllowance,
        currentAllowance,
        allowanceAdjustment, // 양수면 추가 설정(대손상각비), 음수면 환입
        journalEntryPreview: allowanceAdjustment > 0 ? 
          `(차변) 대손상각비 ${allowanceAdjustment} / (대변) 대손충당금 ${allowanceAdjustment}` : 
          `(차변) 대손충당금 ${Math.abs(allowanceAdjustment)} / (대변) 대손충당금환입 ${Math.abs(allowanceAdjustment)}`
      }
    });

  } catch (error: any) {
    console.error('GET aging API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
