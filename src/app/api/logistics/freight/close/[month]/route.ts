import { NextRequest } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runFreightRoute } from '@/lib/logistics/freightRoute';
import { reopenFreightMonth } from '@/services/logistics/freightClose';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ month: string }> }
) {
  return runFreightRoute(
    req,
    'M',
    async ({ cc, uid, userData }) => {
      const { month } = await context.params;
      const body = await req.json().catch(() => ({}));
      const result = await reopenFreightMonth(db, cc, month, body, { uid, userData });
      return { body: result };
    },
    '월 마감 해제에 실패했습니다.'
  );
}
