export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { canWriteCrm } from '../crmWritePermission';
import {
  crmCustomerUpdateSchema,
  normalizeCustomerPayload,
  readCustomer,
} from '../crmCustomerSchema';

type RouteContext = { params: Promise<{ id: string }> | { id: string } };

// PATCH /api/sales/crm/customers/[id] - CRM 고객사 부분 수정
export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });

    const { company_code, role, uid } = authResult.userData || {};
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
    if (!entitlement.allowed) return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });

    const adminDb = getAdminDb();
    const canWrite = await canWriteCrm(uid || authResult.uid, authResult.userData, company_code, adminDb);
    if (!canWrite) return NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 });

    const { id } = await Promise.resolve(context.params);
    if (!id) return NextResponse.json({ error: '고객사 ID가 필요합니다.' }, { status: 400 });

    const docRef = adminDb.collection('Companies').doc(company_code).collection('crm_customers').doc(id);
    const snap = await docRef.get();
    if (!snap.exists) return NextResponse.json({ error: '고객사를 찾을 수 없습니다.' }, { status: 404 });

    const currentData = snap.data() || {};
    if (currentData.is_deleted === true) return NextResponse.json({ error: '이미 삭제된 고객사입니다.' }, { status: 404 });

    const body = await req.json();
    const {
      customer_code: _cc, customer_number: _cn,
      created_at: _ca, created_by: _cb, created_by_name: _cbn,
      id: _id, ...allowedBody
    } = body || {};

    const normalized = normalizeCustomerPayload(allowedBody);
    const parsed = crmCustomerUpdateSchema.safeParse(normalized);
    if (!parsed.success) {
      const fields = parsed.error.issues.map((i) => i.path.join('.')).filter(Boolean).join(', ');
      return NextResponse.json({ error: `유효하지 않은 요청 데이터입니다. (필드: ${fields || 'unknown'})` }, { status: 400 });
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const updatePayload: Record<string, any> = {
      updated_at: now,
      updated_by: uid || authResult.uid || '',
    };

    if (data.customer_name !== undefined) { updatePayload.customer_name = data.customer_name; updatePayload.company_name = data.customer_name; }
    if (data.contact_person !== undefined) { updatePayload.contact_person = data.contact_person; updatePayload.contact_name = data.contact_person; }
    if (data.business_number !== undefined) updatePayload.business_number = data.business_number;
    if (data.contact_phone !== undefined) updatePayload.contact_phone = data.contact_phone;
    if (data.contact_email !== undefined) updatePayload.contact_email = data.contact_email;
    if (data.customer_grade !== undefined) { updatePayload.customer_grade = data.customer_grade; updatePayload.grade = data.customer_grade; }
    if (data.status !== undefined) updatePayload.status = data.status;
    if (data.notes !== undefined) updatePayload.notes = data.notes;

    await docRef.update(updatePayload);

    return NextResponse.json({
      success: true,
      customer: readCustomer({ id, ...currentData, ...updatePayload }),
    });
  } catch (error: any) {
    return apiError(error);
  }
}

// DELETE /api/sales/crm/customers/[id] - CRM 고객사 소프트 삭제
export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });

    const { company_code, role, uid } = authResult.userData || {};
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
    if (!entitlement.allowed) return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });

    const adminDb = getAdminDb();
    const canWrite = await canWriteCrm(uid || authResult.uid, authResult.userData, company_code, adminDb);
    if (!canWrite) return NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 });

    const { id } = await Promise.resolve(context.params);
    if (!id) return NextResponse.json({ error: '고객사 ID가 필요합니다.' }, { status: 400 });

    const docRef = adminDb.collection('Companies').doc(company_code).collection('crm_customers').doc(id);
    const snap = await docRef.get();
    if (!snap.exists) return NextResponse.json({ error: '고객사를 찾을 수 없습니다.' }, { status: 404 });

    const currentData = snap.data() || {};
    if (currentData.is_deleted === true) return NextResponse.json({ error: '이미 삭제된 고객사입니다.' }, { status: 404 });

    const now = new Date().toISOString();
    const deletePayload = {
      is_deleted: true,
      deleted_at: now,
      deleted_by: uid || authResult.uid || '',
      updated_at: now,
      updated_by: uid || authResult.uid || '',
    };

    await docRef.update(deletePayload);

    return NextResponse.json({ success: true, message: '고객사가 삭제되었습니다.' });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/sales/crm/customers/[id]?action=restore - CRM 고객사 복구 (관리자만)
export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const url = new URL(req.url);
    if (url.searchParams.get('action') !== 'restore') {
      return NextResponse.json({ error: '유효하지 않은 요청입니다. (?action=restore 필요)' }, { status: 400 });
    }

    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });

    const { company_code, role, uid } = authResult.userData || {};
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
    if (!entitlement.allowed) return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });

    const normRole = (role || '').toLowerCase();
    const isMasterOrAdmin = normRole === 'master' || normRole === 'admin';
    if (!isMasterOrAdmin) {
      return NextResponse.json({ error: '관리자만 고객사를 복구할 수 있습니다.' }, { status: 403 });
    }

    const { id } = await Promise.resolve(context.params);
    if (!id) return NextResponse.json({ error: '고객사 ID가 필요합니다.' }, { status: 400 });

    const adminDb = getAdminDb();
    const docRef = adminDb.collection('Companies').doc(company_code).collection('crm_customers').doc(id);
    const snap = await docRef.get();
    if (!snap.exists) return NextResponse.json({ error: '고객사를 찾을 수 없습니다.' }, { status: 404 });

    const currentData = snap.data() || {};
    if (currentData.is_deleted !== true) {
      return NextResponse.json({ error: '숨긴 고객사가 아닙니다.' }, { status: 409 });
    }

    const now = new Date().toISOString();
    const restorePayload = {
      is_deleted: false,
      deleted_at: FieldValue.delete(),
      deleted_by: FieldValue.delete(),
      restored_at: now,
      restored_by: uid || authResult.uid || '',
      updated_at: now,
      updated_by: uid || authResult.uid || '',
    };

    await docRef.update(restorePayload);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}

