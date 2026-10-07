import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    return NextResponse.json(
      {
        error:
          '이 자재소요 경로는 종료되었습니다. 자재소요 화면(/api/mrp/explode)과 생산계획의 "제조오더 초안 만들기"를 사용하세요.',
        code: 'USE_MRP_EXPLODE',
      },
      { status: 410 }
    );
  } catch (err: unknown) {
    return apiError(err);
  }
}
