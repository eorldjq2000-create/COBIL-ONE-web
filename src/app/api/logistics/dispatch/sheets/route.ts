import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { apiError } from '@/lib/apiErrorResponse';
import { createDispatchSheet } from '@/services/logistics/dispatchSheets';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const permError = await requireWarehouseWrite(authResult, db);
    if (permError) return permError;

    const body = await req.json().catch(() => ({}));
    const result = await createDispatchSheet(db, authResult.userData.company_code, body, {
      uid: authResult.uid,
      userData: authResult.userData,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json(
        { error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) },
        { status: s }
      );
    }
    return apiError(caught, '배차표 생성 중 서버 오류가 발생했습니다.', 500);
  }
}
