export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { ehsDenied } from '@/lib/ehs/permissions';
import { updateInspectionSchema } from '@/lib/ehs/validation';
import { getSafetyInspectionById, updateSafetyInspection } from '@/services/ehs/inspectionService';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const denied = await ehsDenied(authResult.uid, authResult.userData, 'view');
    if (denied) return denied;

    const { id } = await params;
    const item = await getSafetyInspectionById(company_code, id);
    if (!item) {
      return NextResponse.json({ error: '안전점검 기록을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, item });
  } catch (err: unknown) {
    return apiError(err, '안전점검 상세 조회 중 오류가 발생했습니다.', 500);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name, name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const denied = await ehsDenied(authResult.uid, authResult.userData, 'write');
    if (denied) return denied;

    const { id } = await params;
    const body = await req.json();
    const parsed = updateInspectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: '수정 데이터가 올바르지 않습니다.', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const operator = { uid, name: user_name || name };
    const item = await updateSafetyInspection(company_code, id, parsed.data, operator);
    return NextResponse.json({ success: true, item });
  } catch (err: unknown) {
    return apiError(err, '안전점검 수정 중 오류가 발생했습니다.', 500);
  }
}
