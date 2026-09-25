import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';

// GET: 부서별 연간/월간 통합 예산 현황 조회 (실시간 롤링 합산 적용)
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const { searchParams } = new URL(req.url);
    const year = searchParams.get('year') || new Date().getFullYear().toString();
    const db = getAdminDb();

    // 1. 할당된 기초 예산(BudgetAllocations) 조회
    const allocSnap = await db.collection('Companies').doc(cc)
      .collection('BudgetAllocations').where('year', '==', year).get();
    
    const budgets: Record<string, any> = {};
    allocSnap.docs.forEach(doc => {
      const data = doc.data();
      budgets[data.department] = {
        department: data.department,
        total_allocated: data.amount,
        spent: 0,
        remaining: data.amount
      };
    });

    // 2. 해당 연도의 지출 트랜잭션(BudgetTransactions) 조회 (Append-only 이벤트 로그)
    // NoSQL Hotspotting 방어: 개별 트랜잭션을 가져와서 여기서 롤링 합산(Pre-aggregation 시뮬레이션)
    const txSnap = await db.collection('Companies').doc(cc)
      .collection('BudgetTransactions').where('year', '==', year).get();

    txSnap.docs.forEach(doc => {
      const tx = doc.data();
      if (budgets[tx.department]) {
        budgets[tx.department].spent += tx.amount;
        budgets[tx.department].remaining = budgets[tx.department].total_allocated - budgets[tx.department].spent;
      } else {
        // 할당 내역이 없는데 지출이 있는 경우 임시 객체 생성
        budgets[tx.department] = {
          department: tx.department,
          total_allocated: 0,
          spent: tx.amount,
          remaining: -tx.amount
        };
      }
    });

    return NextResponse.json({ budgets: Object.values(budgets) });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST: 신규 예산 할당 또는 지출 트랜잭션 추가 (Append-only)
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const uid = authResult.uid;
    const db = getAdminDb();
    const body = await req.json();

    const { type, department, year, amount, reason, ref_id } = body;

    if (type !== 'ALLOCATION' && type !== 'EXPENSE') {
      return NextResponse.json({ error: 'Invalid type' }, { status: 400 });
    }

    const canWrite = await checkWritePermission(uid, cc, 'canWriteFinance', db);
    if (!canWrite) {
      return NextResponse.json(
        { error: 'Permission denied. You do not have write access to Finance module.' },
        { status: 403 }
      );
    }

    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Invalid amount: must be a positive integer' }, { status: 400 });
    }

    if (typeof department !== 'string' || department.trim().length < 1 || department.length > 50) {
      return NextResponse.json({ error: 'Invalid department: must be between 1 and 50 characters' }, { status: 400 });
    }

    if (typeof year !== 'string' || !/^\d{4}$/.test(year)) {
      return NextResponse.json({ error: 'Invalid year: must be a 4-digit numeric string' }, { status: 400 });
    }

    if (type === 'ALLOCATION') {
      // 관리자의 부서 예산 할당
      const allocRef = db.collection('Companies').doc(cc).collection('Budgets').doc();
      await allocRef.set({
        department,
        year,
        total_allocated: amount,
        spent: 0,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
      });
      return NextResponse.json({ success: true, id: allocRef.id });
    } else {
      // 기안 상신 등에 의한 지출 트랜잭션 (Append-only)
      const txRef = db.collection('Companies').doc(cc).collection('BudgetTransactions').doc();
      await txRef.set({
        department,
        year,
        amount, // 양수: 지출
        reason: reason || '',
        ref_id: ref_id || '', // 연관된 기안 문서 ID 등
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
      });
      return NextResponse.json({ success: true, id: txRef.id });
    }
  } catch (error: any) {
    return apiError(error);
  }
}
