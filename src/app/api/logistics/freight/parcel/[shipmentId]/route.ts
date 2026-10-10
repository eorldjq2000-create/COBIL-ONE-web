import { NextRequest } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runFreightRoute } from '@/lib/logistics/freightRoute';
import { putParcelFreight } from '@/services/logistics/freightLedgerWrite';

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ shipmentId: string }> }
) {
  return runFreightRoute(
    req,
    'W',
    async ({ cc, uid, userData }) => {
      const { shipmentId } = await context.params;
      const body = await req.json().catch(() => ({}));
      const result = await putParcelFreight(db, cc, shipmentId, body, { uid, userData });
      return { body: result };
    },
    '택배 운임 입력에 실패했습니다.'
  );
}
