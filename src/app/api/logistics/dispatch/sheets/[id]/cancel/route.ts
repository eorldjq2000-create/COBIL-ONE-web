import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runDispatchRoute } from '@/lib/dispatch/dispatchRoute';
import { cancelDispatchSheet } from '@/services/logistics/dispatchEnd';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  return runDispatchRoute(
    req,
    context,
    async ({ cc, id, uid, userData }) => {
      const body = await req.json().catch(() => ({}));
      const result = await cancelDispatchSheet(
        db,
        cc,
        id,
        body,
        { uid, userData },
        { now: new Date() }
      );
      return { status: 200, body: result };
    },
    '배차 취소 처리 중 서버 오류가 발생했습니다.'
  );
}
