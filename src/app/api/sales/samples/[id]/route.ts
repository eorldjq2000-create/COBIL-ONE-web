export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { checkSalesWrite } from '@/lib/sales/samples/permissions';
import { TransitionSampleSchema } from '@/lib/sales/samples/validation';
import { transitionSampleRequest } from '@/services/sales/samples/sampleTransitionService';
import { getSampleRequestById } from '@/services/sales/samples/sampleQueryService';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse>;
export async function GET(
  req: NextRequest,
  context: { params: any }
): Promise<NextResponse>;
export async function GET(
  req: NextRequest,
  { params }: { params: any }
) {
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

    const { id } = await params;
    const sample = await getSampleRequestById(company_code, id, authResult.userData);
    if (!sample) {
      return NextResponse.json({ error: '샘플 요청을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, sample });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse>;
export async function PATCH(
  req: NextRequest,
  context: { params: any }
): Promise<NextResponse>;
export async function PATCH(
  req: NextRequest,
  { params }: { params: any }
) {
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

    const hasWrite = await checkSalesWrite(authResult.userData, role, uid || authResult.uid, company_code);
    if (!hasWrite) {
      return NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const parseResult = TransitionSampleSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: '상태 전이 데이터 검증 실패', details: parseResult.error.flatten() }, { status: 400 });
    }

    const updated = await transitionSampleRequest(
      company_code,
      id,
      parseResult.data,
      { uid: uid || authResult.uid, name: user_name }
    );

    return NextResponse.json({ success: true, sample: updated });
  } catch (error: unknown) {
    if (error instanceof AccountingMonthLockedError || (error as { code?: string })?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json({ error: '회계 마감된 달입니다.', code: 'ACCOUNTING_MONTH_LOCKED' }, { status: 409 });
    }
    return apiError(error);
  }
}
