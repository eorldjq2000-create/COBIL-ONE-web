import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getBackupBucket } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { parseOfflineFilePath } from '@/lib/storage/offlineFilePath';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const cc = authResult.userData.company_code;
    if (!cc) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const path = req.nextUrl.searchParams.get('path');
    const parsed = parseOfflineFilePath(path);
    if (!parsed) {
      return NextResponse.json(
        { error: 'INVALID_PATH' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (parsed.cc !== cc) {
      return NextResponse.json(
        { error: 'NOT_FOUND' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const nowMs = Date.now();
    const [url] = await getBackupBucket()
      .file(path as string)
      .getSignedUrl({ action: 'read', expires: nowMs + 5 * 60 * 1000 });

    return NextResponse.json(
      { url },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (caught: unknown) {
    return apiError(caught, '첨부 파일을 열 수 없습니다.', 500);
  }
}
