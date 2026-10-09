export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { canWriteCrm } from './crmWritePermission';
import {
  crmCustomerBaseSchema,
  normalizeCustomerPayload,
  readCustomer,
} from './crmCustomerSchema';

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

    const isDeletedOnly = new URL(req.url).searchParams.get('deleted') === '1';
    if (isDeletedOnly) {
      const normRole = (role || '').toLowerCase();
      const isMasterOrAdmin = normRole === 'master' || normRole === 'admin';
      if (!isMasterOrAdmin) {
        return NextResponse.json({ error: '관리자만 숨긴 고객사를 볼 수 있습니다.' }, { status: 403 });
      }
    }

    const adminDb = getAdminDb();
    const snapshot = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('crm_customers')
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const customers = snapshot.docs
      .map((doc: any) => ({
        id: doc.id,
        ...doc.data(),
      }))
      .filter((doc: any) => (isDeletedOnly ? doc.is_deleted === true : doc.is_deleted !== true))
      .map(readCustomer);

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
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const canWrite = await canWriteCrm(uid || authResult.uid, authResult.userData, company_code, adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 });
    }

    const body = await req.json();
    const normalized = normalizeCustomerPayload(body);
    const parsed = crmCustomerBaseSchema.safeParse(normalized);
    if (!parsed.success) {
      const fields = parsed.error.issues.map((i) => i.path.join('.')).filter(Boolean).join(', ');
      return NextResponse.json(
        { error: `유효하지 않은 요청 데이터입니다. (필드: ${fields || 'unknown'})` },
        { status: 400 }
      );
    }

    const data = parsed.data;

    let customer_code = '';
    try {
      customer_code = await generateDocNumber({ company_code, prefix: 'CU' });
    } catch {
      const kst = new Date(Date.now() + 9 * 3600 * 1000);
      const ym = `${kst.getUTCFullYear()}${String(kst.getUTCMonth() + 1).padStart(2, '0')}`;
      customer_code = `CU-${ym}-00001`;
    }

    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('crm_customers')
      .doc();

    const now = new Date().toISOString();
    const customerRecord = {
      customer_name: data.customer_name,
      company_name: data.customer_name,
      customer_code,
      customer_number: customer_code,
      business_number: data.business_number || '',
      contact_person: data.contact_person || '',
      contact_name: data.contact_person || '',
      contact_phone: data.contact_phone || '',
      contact_email: data.contact_email || '',
      customer_grade: data.customer_grade || 'C',
      grade: data.customer_grade || 'C',
      status: data.status || 'ACTIVE',
      notes: data.notes || '',
      is_deleted: false,
      created_by: uid || authResult.uid || '',
      created_by_name: user_name || '담당자',
      created_at: now,
      updated_at: now,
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
