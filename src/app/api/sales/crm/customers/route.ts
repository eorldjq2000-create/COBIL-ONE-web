export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';

// GET /api/sales/crm/customers - CRM 고객사 목록 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const snapshot = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('crm_customers')
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const customers = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, customers });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/sales/crm/customers - CRM 고객사 신규 등록
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const {
      company_name,
      contact_name,
      contact_phone,
      contact_email,
      credit_limit = 0,
      ar_balance = 0,
      notes,
    } = body;

    if (!company_name || typeof company_name !== 'string' || !company_name.trim()) {
      return NextResponse.json({ error: 'company_name(고객사명)은 필수 항목입니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('crm_customers')
      .doc();

    const customerRecord = {
      company_name: company_name.trim(),
      contact_name: contact_name || '',
      contact_phone: contact_phone || '',
      contact_email: contact_email || '',
      credit_limit: Number(credit_limit || 0),
      ar_balance: Number(ar_balance || 0),
      notes: notes || '',
      created_by: uid,
      created_by_name: user_name || '담당자',
      created_at: new Date().toISOString(),
    };

    await docRef.set(customerRecord);

    return NextResponse.json(
      { success: true, customerId: docRef.id, customer: { id: docRef.id, ...customerRecord } },
      { status: 201 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
