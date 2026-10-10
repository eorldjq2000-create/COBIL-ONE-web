import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { createDefaultTradeStore } from '@/lib/trade/adapters/tradeObjectStore';
import { authorizeTrade, readJsonBody, tradeErrorResponse } from './_http';
import { createTradeDocument } from '@/services/trade/tradeDocCreate';

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const store = createDefaultTradeStore();
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const body = await readJsonBody(req, 32768);
    const idemKey = req.headers.get('idempotency-key');

    const res = await createTradeDocument(getAdminDb(), auth, body, idemKey, {
      store,
    });

    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
