import { NextRequest } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runFreightRoute } from '@/lib/logistics/freightRoute';
import { listFreight } from '@/services/logistics/freightLedgerRead';

export async function GET(req: NextRequest) {
  return runFreightRoute(
    req,
    'V',
    async ({ cc, uid, userData }) => {
      const month = req.nextUrl.searchParams.get('month');
      const type = req.nextUrl.searchParams.get('type');
      const result = await listFreight(db, cc, { month, type }, { uid, userData });
      return { body: result };
    },
    '운임 장부 조회에 실패했습니다.'
  );
}
