export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';

// GET /api/sales/crm/leads - CRM 리드 목록 조회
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
      .collection('SalesLeads')
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const leads = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, leads });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/sales/crm/leads - CRM 리드 신규 등록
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
      interest_item,
      estimated_budget = 0,
      source = 'DIRECT_INQUIRY',
      notes,
    } = body;

    if (!company_name || typeof company_name !== 'string' || !company_name.trim()) {
      return NextResponse.json({ error: 'company_name(기업명)은 필수 필드입니다.' }, { status: 400 });
    }

    if (!contact_name || typeof contact_name !== 'string' || !contact_name.trim()) {
      return NextResponse.json({ error: 'contact_name(담당자명)은 필수 필드입니다.' }, { status: 400 });
    }

    const leadDocNo = await generateDocNumber({
      company_code: company_code,
      prefix: 'LEAD',
    });

    const adminDb = getAdminDb();
    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('SalesLeads')
      .doc();

    const leadRecord = {
      lead_number: leadDocNo,
      company_name: company_name.trim(),
      contact_name: contact_name.trim(),
      contact_phone: contact_phone || '',
      contact_email: contact_email || '',
      interest_item: interest_item || '',
      estimated_budget: Number(estimated_budget || 0),
      source,
      status: 'NEW',
      notes: notes || '',
      created_by: uid,
      created_by_name: user_name || '담당자',
      created_at: new Date().toISOString(),
    };

    await docRef.set(leadRecord);

    return NextResponse.json(
      { success: true, leadId: docRef.id, lead: { id: docRef.id, ...leadRecord } },
      { status: 201 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
