import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { createDefaultTradeStore } from '@/lib/trade/adapters/tradeObjectStore';
import { createDefaultTradeEngines } from '@/services/trade/tradeEngines';
import { advanceDocument } from '@/services/trade/tradeAdvance';
import { authorizeTrade, tradeErrorResponse } from '../../_http';

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const store = createDefaultTradeStore();
    const db = getAdminDb();
    const { retryer } = createDefaultTradeEngines(db);
    const { id } = await params;

    const res = await advanceDocument(db, auth, id, {
      store,
      retryer,
    });

    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
