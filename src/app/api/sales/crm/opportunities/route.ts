export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { assertTransition } from '@/lib/state-machines/assertTransition';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';

function getPermFlag(userData: unknown, key: string): boolean | undefined {
  if (!userData || typeof userData !== 'object') return undefined;
  const u = userData as Record<string, Record<string, unknown> | undefined>;
  for (const f of ['permissions', 'custom_permissions'] as const) {
    const v = u[f]?.[key];
    if (typeof v === 'boolean') return v;
  }
  return undefined;
}

async function checkSalesWrite(userData: unknown, role: string | undefined, uid: string | undefined, cc: string): Promise<boolean> {
  const normRole = (role || '').toLowerCase();
  if (normRole === 'master' || normRole === 'admin') return true;
  const p = getPermFlag(userData, 'canWriteSales');
  if (p !== undefined) return p;
  if (normRole === 'viewer') return false;
  if (normRole === 'sales_rep') return true;
  if (!uid) return false;
  try { return await checkWritePermission(uid, cc, 'canWriteSales', getAdminDb()); } catch { return false; }
}

// GET /api/sales/crm/opportunities - CRM 영업기회 목록 조회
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

    const snapshot = await getAdminDb()
      .collection('Companies').doc(company_code).collection('SalesOpportunities')
      .orderBy('created_at', 'desc').limit(100).get();

    const opportunities = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, opportunities });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/sales/crm/opportunities - CRM 영업기회 신규 등록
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

    if (!await checkSalesWrite(authResult.userData, role, uid || authResult.uid, company_code)) {
      return NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 });
    }

    const body = await req.json();
    const { opportunity_name, customer_id, customer_name, expected_amount = 0, expected_close_date, win_probability = 20, items = [], notes } = body;

    if (!opportunity_name || typeof opportunity_name !== 'string' || !opportunity_name.trim()) {
      return NextResponse.json({ error: 'opportunity_name(영업기회명)은 필수 필드입니다.' }, { status: 400 });
    }

    if (!customer_name || typeof customer_name !== 'string' || !customer_name.trim()) {
      return NextResponse.json({ error: 'customer_name(고객사명)은 필수 필드입니다.' }, { status: 400 });
    }

    const oppDocNo = await generateDocNumber({ company_code, prefix: 'OPP' });
    const docRef = getAdminDb().collection('Companies').doc(company_code).collection('SalesOpportunities').doc();

    const oppRecord = {
      opportunity_number: oppDocNo,
      opportunity_name: opportunity_name.trim(),
      customer_id: customer_id || '',
      customer_name: customer_name.trim(),
      expected_amount: Number(expected_amount || 0),
      expected_close_date: expected_close_date || '',
      win_probability: Number(win_probability ?? 20),
      items: Array.isArray(items) ? items : [],
      stage: 'LEAD',
      notes: notes || '',
      created_by: uid,
      created_by_name: user_name || '담당자',
      created_at: new Date().toISOString(),
    };

    await docRef.set(oppRecord);

    return NextResponse.json(
      { success: true, opportunityId: docRef.id, opportunity: { id: docRef.id, ...oppRecord } },
      { status: 201 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}

// PATCH /api/sales/crm/opportunities - CRM 영업기회 단계 전이 (FSM)
export async function PATCH(req: NextRequest) {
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

    if (!await checkSalesWrite(authResult.userData, role, uid || authResult.uid, company_code)) {
      return NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 });
    }

    const body = await req.json();
    const { opportunityId, nextStage, winProbability, lossReason } = body;

    if (!opportunityId || !nextStage) {
      return NextResponse.json({ error: 'opportunityId와 nextStage는 필수 필드입니다.' }, { status: 400 });
    }

    const docRef = getAdminDb().collection('Companies').doc(company_code).collection('SalesOpportunities').doc(opportunityId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Target Sales Opportunity not found' }, { status: 404 });
    }

    const currentData = snap.data()!;
    const currentStage = currentData.stage || 'LEAD';

    assertTransition('SALES_OPPORTUNITY', currentStage, nextStage);

    // 승률 기본값 설정 (QUALIFIED:40, PROPOSAL:60, NEGOTIATION:80, WON:100, LOST:0)
    const winProbMap: Record<string, number> = { QUALIFIED: 40, PROPOSAL: 60, NEGOTIATION: 80, WON: 100, LOST: 0 };
    const defaultWinProb = winProbMap[nextStage] ?? 20;

    const finalWinProb = typeof winProbability === 'number' ? winProbability : defaultWinProb;

    const updateFields: Record<string, any> = {
      stage: nextStage,
      win_probability: finalWinProb,
      updated_by: uid,
      updated_by_name: user_name || '담당자',
      updated_at: new Date().toISOString(),
    };

    if (nextStage === 'LOST' && lossReason) {
      updateFields.loss_reason = String(lossReason).trim();
    }

    await docRef.update(updateFields);

    return NextResponse.json({
      success: true,
      opportunity: { id: opportunityId, ...currentData, ...updateFields },
    });
  } catch (error: any) {
    return apiError(error);
  }
}
