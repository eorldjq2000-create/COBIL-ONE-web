import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { createDefaultTradeStore } from '@/lib/trade/adapters/tradeObjectStore';
import { authorizeTrade, tradeErrorResponse } from '../../../_http';
import { getTradeFileUrl } from '@/services/trade/tradeDocQuery';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; n: string }> }
): Promise<NextResponse> {
  try {
    const store = createDefaultTradeStore();
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const { id, n } = await params;
    const res = await getTradeFileUrl(getAdminDb(), auth, id, n, { store });
    return NextResponse.json(res.body, {
      status: res.status,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
