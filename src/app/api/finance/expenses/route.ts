import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { ExpensePayloadSchema } from '@/validators/finance.schema';
import { FinanceService } from '@/services/finance.service';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { getAdminDb } from '@/lib/firebase-admin';
import { notifyBudgetCrossing } from '@/services/budget/expenseBudgetGate';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const isAllowed = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!isAllowed) {
      return NextResponse.json({ error: '지출 등록 권한이 없습니다' }, { status: 403 });
    }

    const body = await req.json();
    const result = ExpensePayloadSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const expResult = await FinanceService.createExpense(company_code, result.data, uid);

    if (expResult.posting) {
      await notifyBudgetCrossing({
        db: adminDb,
        company_code,
        department_id: expResult.posting.department_id,
        account_code: expResult.posting.account_code,
        date: expResult.posting.date,
        amount: expResult.posting.amount,
      }).catch(err => console.warn('[expenses POST] notify error:', err));
    }

    return NextResponse.json({ success: true, expenseId: expResult.expenseId, journalId: expResult.journalId });
  } catch (error: any) {
    console.error('API /finance/expenses POST error:', error);
    if (error.statusCode === 409 || error.code === 'IDEMPOTENCY_COLLISION' || String(error).includes('Idempotency collision')) {
      return NextResponse.json({ error: 'Duplicate request blocked' }, { status: 409 });
    }
    if (error.statusCode === 404 || error.code === 'DEPT_NOT_FOUND') {
      return NextResponse.json({ error: '부서를 찾을 수 없습니다' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const isAllowed = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!isAllowed) {
      return NextResponse.json({ error: '지출 삭제 권한이 없습니다' }, { status: 403 });
    }

    const url = new URL(req.url);
    const expenseId = url.searchParams.get('id');
    if (!expenseId) {
      return NextResponse.json({ error: 'Missing expense ID' }, { status: 400 });
    }

    await FinanceService.deleteExpense(company_code, expenseId, uid, isAllowed);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('API /finance/expenses DELETE error:', error);
    if (error.code === 'EXPENSE_HAS_APPROVAL') {
      return NextResponse.json({
        error: '결재를 통해 생성된 지출은 삭제할 수 없습니다. 결재 문서에서 처리하세요.',
        code: error.code,
      }, { status: 409 });
    }
    if (error.statusCode === 404 || error.code === 'NOT_FOUND' || String(error).includes('Expense not found')) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }
    if (error.statusCode === 403 || error.code === 'FORBIDDEN' || String(error).includes('Permission Denied')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
