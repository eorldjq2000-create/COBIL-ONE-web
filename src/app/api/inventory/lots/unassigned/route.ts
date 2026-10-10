import { NextRequest, NextResponse } from 'next/server';
import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import { lotWorkError } from '../_work';
import { listUnassigned } from '@/services/inventory/lotUnassignedList';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authRes = await authorizeLotRead(req);
    if ('res' in authRes) return authRes.res;

    const { searchParams } = new URL(req.url);
    const rawStatus = searchParams.get('status') || 'open';
    if (rawStatus !== 'open' && rawStatus !== 'closed') {
      return NextResponse.json(
        { error: 'INVALID_STATUS', code: 'INVALID_STATUS' },
        { status: 400 }
      );
    }

    const month = searchParams.get('month') || null;
    if (month !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json(
        { error: 'INVALID_MONTH', code: 'INVALID_MONTH' },
        { status: 400 }
      );
    }

    const result = await listUnassigned(authRes.ctx, {
      status: rawStatus as 'open' | 'closed',
      month,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return lotWorkError(err);
  }
}
