import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { NextResponse } from 'next/server';
import { ExpensePayloadSchema } from '@/validators/finance.schema';
import { FinanceService } from '@/services/finance.service';
import { getAuth } from 'firebase-admin/auth';
import { getAdminApp } from '@/lib/firebase-admin';

getAdminApp();

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('Project ID missing');
    const decodedToken = await verifyFirebaseIdToken(token, projectId);
    const company_code = decodedToken.company_code || decodedToken['companyCode'];

    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found in token' }, { status: 403 });
    }

    const body = await req.json();
    
    // Zod validation (200-line architecture rule: handled by schema)
    const result = ExpensePayloadSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid payload', details: result.error.issues }, { status: 400 });
    }

    const expenseId = await FinanceService.createExpense(company_code, result.data, decodedToken.uid);

    return NextResponse.json({ success: true, expenseId });
  } catch (error: any) {
    console.error('API /finance/expenses POST error:', error);
    
    // Handle idempotency collision specifically
    if (error.message?.includes('Idempotency collision')) {
       return NextResponse.json({ error: 'Duplicate request blocked' }, { status: 409 });
    }

    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('Project ID missing');
    const decodedToken = await verifyFirebaseIdToken(token, projectId);
    const company_code = decodedToken.company_code || decodedToken['companyCode'];
    
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    const url = new URL(req.url);
    const expenseId = url.searchParams.get('id');

    if (!expenseId) {
      return NextResponse.json({ error: 'Missing expense ID' }, { status: 400 });
    }

    const isMasterOrAdmin = decodedToken.role === 'master' || decodedToken.role === 'admin';
    await FinanceService.deleteExpense(company_code, expenseId, decodedToken.uid, isMasterOrAdmin);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('API /finance/expenses DELETE error:', error);
    if (error.message?.includes('Permission Denied')) {
       return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
