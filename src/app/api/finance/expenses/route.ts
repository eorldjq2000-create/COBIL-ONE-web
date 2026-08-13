import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { ExpensePayloadSchema } from '@/validators/finance.schema';
import { FinanceService } from '@/services/finance.service';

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

    const body = await req.json();
    const result = ExpensePayloadSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const expenseId = await FinanceService.createExpense(company_code, result.data, uid);

    return NextResponse.json({ success: true, expenseId });
  } catch (error: any) {
    console.error('API /finance/expenses POST error:', error);
    if (error.message?.includes('Idempotency collision')) {
       return NextResponse.json({ error: 'Duplicate request blocked' }, { status: 409 });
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
    const userData = authResult.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    const url = new URL(req.url);
    const expenseId = url.searchParams.get('id');

    if (!expenseId) {
      return NextResponse.json({ error: 'Missing expense ID' }, { status: 400 });
    }

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    await FinanceService.deleteExpense(company_code, expenseId, uid, isMasterOrAdmin);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('API /finance/expenses DELETE error:', error);
    if (error.message?.includes('Permission Denied')) {
       return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
