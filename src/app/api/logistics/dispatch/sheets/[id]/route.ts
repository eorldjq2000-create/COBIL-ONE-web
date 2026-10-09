import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { apiError } from '@/lib/apiErrorResponse';
import { updateDispatchSheet, deleteDispatchSheet } from '@/services/logistics/dispatchSheets';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: '배차표 ID가 필요합니다.' }, { status: 400 });
    }

    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const permError = await requireWarehouseWrite(authResult, db);
    if (permError) return permError;

    const body = await req.json().catch(() => ({}));
    const result = await updateDispatchSheet(db, authResult.userData.company_code, id, body, {
      uid: authResult.uid,
      userData: authResult.userData,
    });
    return NextResponse.json(result);
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json(
        { error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) },
        { status: s }
      );
    }
    return apiError(caught, '배차표 저장 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: '배차표 ID가 필요합니다.' }, { status: 400 });
    }

    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const permError = await requireWarehouseWrite(authResult, db);
    if (permError) return permError;

    const { searchParams } = new URL(req.url);
    const versionParam = searchParams.get('version');
    const version = versionParam ? Number(versionParam) : undefined;

    const result = await deleteDispatchSheet(db, authResult.userData.company_code, id, version, {
      uid: authResult.uid,
      userData: authResult.userData,
    });
    return NextResponse.json(result);
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json(
        { error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) },
        { status: s }
      );
    }
    return apiError(caught, '배차표 삭제 중 서버 오류가 발생했습니다.', 500);
  }
}
