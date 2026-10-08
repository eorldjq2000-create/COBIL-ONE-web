import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { resolveScan, WarehouseNotFoundError } from '@/lib/barcode/resolveScan';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json(
        { error: 'Forbidden: No company code found for user' },
        { status: 403 }
      );
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Bad Request: Invalid JSON' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Bad Request: Body must be an object' }, { status: 400 });
    }

    const { code, listId } = body;

    if (typeof code !== 'string') {
      return NextResponse.json({ error: 'Bad Request: code must be a string' }, { status: 400 });
    }

    const trimmedCode = code.trim();
    if (trimmedCode.length === 0) {
      return NextResponse.json({ error: 'Bad Request: code cannot be empty' }, { status: 400 });
    }

    if (code.length > 64) {
      return NextResponse.json({ error: 'Bad Request: code exceeds 64 characters' }, { status: 400 });
    }

    if (listId !== undefined && listId !== null) {
      if (typeof listId !== 'string' || listId.trim().length === 0) {
        return NextResponse.json({ error: 'Bad Request: listId must be a non-empty string' }, { status: 400 });
      }
    }

    const adminDb = getAdminDb();
    const result = await resolveScan(adminDb, company_code, authResult.userData, {
      code: trimmedCode,
      listId: typeof listId === 'string' ? listId.trim() : undefined,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof WarehouseNotFoundError) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    return apiError(err, '스캔 해석 처리 중 오류가 발생했습니다.');
  }
}
