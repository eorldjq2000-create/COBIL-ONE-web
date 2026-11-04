import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { runSerialBackfill } from '@/services/inventory/serials/backfillSerials';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { userData, uid } = authResult;
    const company_code = userData.company_code;
    const role = userData.role || 'user';

    if (role !== 'master') {
      return NextResponse.json(
        { error: '마스터 관리자만 백필을 실행할 수 있습니다.', code: 'FORBIDDEN' },
        { status: 403 }
      );
    }

    const result = await runSerialBackfill(db, company_code, uid);

    return NextResponse.json({
      success: true,
      message: '시리얼 대장 백필이 완료되었습니다.',
      ...result,
    });
  } catch (caught: unknown) {
    console.error('Error in POST /api/inventory/serials/backfill:', caught);
    return NextResponse.json(
      { error: '백필 작업 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
