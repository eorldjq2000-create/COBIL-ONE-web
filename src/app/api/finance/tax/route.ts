import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.status !== 200 || !authResult.uid) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid } = authResult;

    const data = await request.json();
    const { cc, type, client, supply_amount, tax_amount, date, app_no } = data;

    if (!cc || !client || supply_amount === undefined) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    
    // 회사 코드에 세금계산서 등록
    const invoiceRef = adminDb.collection('Companies').doc(cc).collection('TaxInvoices').doc();
    
    await invoiceRef.set({
      type,
      client,
      supply_amount: Number(supply_amount),
      tax_amount: Number(tax_amount),
      date,
      status: 'SUCCESS',
      app_no,
      created_at: FieldValue.serverTimestamp(),
      created_by: uid
    });

    return NextResponse.json({ success: true, id: invoiceRef.id });

  } catch (error: any) {
    console.error('Tax invoice creation error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
