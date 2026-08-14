import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    const data = await request.json();
    const { cc, type, client, supply_amount, tax_amount, date, app_no } = data;

    // Cross-tenant IDOR 방어: 클라이언트가 보낸 cc가 세션의 company_code와 다르면 즉시 차단
    if (cc && cc !== company_code) {
      return NextResponse.json({ error: 'Forbidden: Company code mismatch' }, { status: 403 });
    }

    if (!client || supply_amount === undefined) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    
    // 회사 코드에 세금계산서 등록 (검증된 company_code 사용)
    const invoiceRef = adminDb.collection('Companies').doc(company_code).collection('TaxInvoices').doc();
    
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
