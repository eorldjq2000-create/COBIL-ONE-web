import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { createDefaultTradeStore } from '@/lib/trade/adapters/tradeObjectStore';
import { authorizeTrade, readJsonBody, tradeErrorResponse } from './_http';
import { createTradeDocument } from '@/services/trade/tradeDocCreate';
import { listTradeDocuments } from '@/services/trade/tradeDocQuery';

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

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const sp = req.nextUrl.searchParams;
    const status = sp.get('status');
    const shipment_id = sp.get('shipment_id');
    const lc_id = sp.get('lc_id');
    const cursor = sp.get('cursor');

    const res = await listTradeDocuments(getAdminDb(), auth, {
      status,
      shipment_id,
      lc_id,
      cursor,
    });

    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
