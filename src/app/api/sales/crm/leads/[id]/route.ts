export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { canWriteCrm } from '../../customers/crmWritePermission';
import {
  leadPatchSchema,
  buildLeadPatchPayload,
  buildLeadDeletePayload,
  generateFallbackCustomerCode,
  validateAndBuildCustomerRecord,
  buildConvertLeadPayload,
} from './leadMutations';

type RouteContext = { params: Promise<{ id: string }> | { id: string } };

async function authorizeLeadRequest(req: NextRequest, context: RouteContext) {
  const authResult = await verifyUser(req);
  if ('error' in authResult) {
    return { ok: false as const, response: NextResponse.json({ error: authResult.error }, { status: authResult.status }) };
  }
  const { company_code, role, uid, user_name } = authResult.userData || {};
  if (!company_code) {
    return { ok: false as const, response: NextResponse.json({ error: 'Company code missing' }, { status: 400 }) };
  }
  const entitlement = await checkModuleEntitlement(company_code, 'sales', role);
  if (!entitlement.allowed) {
    return { ok: false as const, response: NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 }) };
  }
  const adminDb = getAdminDb();
  const canWrite = await canWriteCrm(uid || authResult.uid, authResult.userData, company_code, adminDb);
  if (!canWrite) {
    return { ok: false as const, response: NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 }) };
  }
  const { id } = await Promise.resolve(context.params);
  if (!id || typeof id !== 'string' || !id.trim()) {
    return { ok: false as const, response: NextResponse.json({ error: '리드 ID가 필요합니다.' }, { status: 400 }) };
  }
  const leadId = id.trim();
  const leadRef = adminDb.collection('Companies').doc(company_code).collection('SalesLeads').doc(leadId);
  return { ok: true as const, id: leadId, company_code, uid: uid || authResult.uid || '', user_name: user_name || '담당자', adminDb, leadRef };
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const auth = await authorizeLeadRequest(req, context);
    if (!auth.ok) return auth.response;
    const body = await req.json().catch(() => null);
    const parsed = leadPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 상태값입니다.' }, { status: 400 });
    }
    const snap = await auth.leadRef.get();
    if (!snap.exists) return NextResponse.json({ error: '리드를 찾을 수 없습니다.' }, { status: 404 });
    const currentData = snap.data() || {};
    if (currentData.is_deleted === true) return NextResponse.json({ error: '삭제된 리드입니다.' }, { status: 404 });
    if (currentData.converted_customer_id || currentData.status === 'CONVERTED') {
      return NextResponse.json({ error: '이미 전환된 리드는 상태를 변경할 수 없습니다.' }, { status: 409 });
    }
    const updatePayload = buildLeadPatchPayload(parsed.data.status, auth.uid, new Date().toISOString());
    const txResult = await auth.adminDb.runTransaction(async (tx: any) => {
      const txSnap = await tx.get(auth.leadRef);
      if (!txSnap.exists) return { status: 404, error: '리드를 찾을 수 없습니다.' };
      const txData = txSnap.data() || {};
      if (txData.is_deleted === true) return { status: 404, error: '삭제된 리드입니다.' };
      if (txData.converted_customer_id || txData.status === 'CONVERTED') {
        return { status: 409, error: '이미 전환된 리드는 상태를 변경할 수 없습니다.' };
      }
      tx.update(auth.leadRef, updatePayload);
      return { status: 200, lead: { id: auth.id, ...txData, ...updatePayload } };
    });
    if (txResult.error) {
      return NextResponse.json({ error: txResult.error }, { status: txResult.status });
    }
    return NextResponse.json({ success: true, lead: txResult.lead });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const auth = await authorizeLeadRequest(req, context);
    if (!auth.ok) return auth.response;
    const snap = await auth.leadRef.get();
    if (!snap.exists) return NextResponse.json({ error: '리드를 찾을 수 없습니다.' }, { status: 404 });
    const currentData = snap.data() || {};
    if (currentData.is_deleted === true) return NextResponse.json({ error: '이미 삭제된 리드입니다.' }, { status: 404 });
    await auth.leadRef.update(buildLeadDeletePayload(auth.uid, new Date().toISOString()));
    return NextResponse.json({ success: true, message: '리드가 삭제되었습니다.' });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const auth = await authorizeLeadRequest(req, context);
    if (!auth.ok) return auth.response;
    if (new URL(req.url).searchParams.get('action') !== 'convert') {
      return NextResponse.json({ error: '유효하지 않은 액션입니다.' }, { status: 400 });
    }
    const { id, company_code, uid, user_name, adminDb, leadRef } = auth;
    let customer_code = '';
    try {
      customer_code = await generateDocNumber({ company_code, prefix: 'CU' });
    } catch {
      customer_code = generateFallbackCustomerCode();
    }
    const now = new Date().toISOString();
    const result = await adminDb.runTransaction(async (tx: any) => {
      const leadSnap = await tx.get(leadRef);
      if (!leadSnap.exists) return { status: 404, error: '리드를 찾을 수 없습니다.' };
      const lead = leadSnap.data() || {};
      if (lead.is_deleted === true) return { status: 404, error: '삭제된 리드입니다.' };
      if (lead.converted_customer_id) {
        return { status: 200, alreadyConverted: true, customerId: lead.converted_customer_id };
      }
      const validation = validateAndBuildCustomerRecord({ lead, leadId: id, customer_code, uid, user_name, now });
      if (!validation.success) return { status: 400, error: validation.error };
      const customerRef = adminDb.collection('Companies').doc(company_code).collection('crm_customers').doc();
      tx.set(customerRef, validation.customerRecord);
      tx.update(leadRef, buildConvertLeadPayload(customerRef.id, uid, now));
      return { status: 201, customerId: customerRef.id };
    });
    if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });
    if (result.alreadyConverted) {
      return NextResponse.json({ success: true, customerId: result.customerId, alreadyConverted: true }, { status: 200 });
    }
    return NextResponse.json({ success: true, customerId: result.customerId }, { status: 201 });
  } catch (error: any) {
    return apiError(error);
  }
}
