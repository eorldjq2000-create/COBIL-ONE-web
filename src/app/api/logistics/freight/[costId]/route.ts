import { NextRequest } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runFreightRoute } from '@/lib/logistics/freightRoute';
import { updateFreightCost } from '@/services/logistics/freightLedgerWrite';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ costId: string }> }
) {
  return runFreightRoute(
    req,
    'W',
    async ({ cc, uid, userData }) => {
      const { costId } = await context.params;
      const body = await req.json().catch(() => ({}));
      const result = await updateFreightCost(db, cc, costId, body, { uid, userData });
      return { body: result };
    },
    '운임 수정에 실패했습니다.'
  );
}
