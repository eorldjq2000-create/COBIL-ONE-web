import { NextRequest } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runFreightRoute } from '@/lib/logistics/freightRoute';
import { closeFreightMonth } from '@/services/logistics/freightClose';

export async function POST(req: NextRequest) {
  return runFreightRoute(
    req,
    'M',
    async ({ cc, uid, userData }) => {
      const body = await req.json().catch(() => ({}));
      const result = await closeFreightMonth(db, cc, body?.month, { uid, userData });
      return { body: result, status: 200 };
    },
    '월 마감 처리에 실패했습니다.'
  );
}
