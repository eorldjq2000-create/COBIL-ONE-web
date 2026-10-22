import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authorizeTrade, tradeErrorResponse } from '../../../documents/_http';
import { getTradeTracking } from '@/services/trade/tradeTracking';
import { createDefaultCustomsFetcher } from '@/lib/trade/customsTracking';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) return auth;

    const p = await params;
    const res = await getTradeTracking(getAdminDb(), auth, p.id, {
      fetchTracking: createDefaultCustomsFetcher(),
    });
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
