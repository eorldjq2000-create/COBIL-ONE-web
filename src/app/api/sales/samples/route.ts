export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { checkSalesWrite } from '@/lib/sales/samples/permissions';
import { CreateSampleSchema } from '@/lib/sales/samples/validation';
import { createSampleRequest } from '@/services/sales/samples/sampleCreateService';
import { listSampleRequests } from '@/services/sales/samples/sampleQueryService';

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

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;
    const opportunity_id = searchParams.get('opportunity_id') || undefined;
    const client_id = searchParams.get('client_id') || undefined;
    const search = searchParams.get('search') || undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : 100;

    const samples = await listSampleRequests(company_code, authResult.userData, {
      status,
      opportunity_id,
      client_id,
      search,
      limit,
    });

    return NextResponse.json({ success: true, samples });
  } catch (error: unknown) {
    return apiError(error);
  }
}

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

    const hasWrite = await checkSalesWrite(authResult.userData, role, uid || authResult.uid, company_code);
    if (!hasWrite) {
      return NextResponse.json({ error: '영업 쓰기 권한이 없습니다. (권한: canWriteSales)' }, { status: 403 });
    }

    const body = await req.json();
    const parseResult = CreateSampleSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: '입력 데이터 검증 실패', details: parseResult.error.flatten() }, { status: 400 });
    }

    const sample = await createSampleRequest(
      company_code,
      parseResult.data,
      { uid: uid || authResult.uid, name: user_name }
    );

    return NextResponse.json(
      { success: true, sampleId: sample.id, sample },
      { status: 201 }
    );
  } catch (error: unknown) {
    return apiError(error);
  }
}
