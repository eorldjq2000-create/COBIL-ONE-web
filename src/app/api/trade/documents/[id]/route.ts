import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { createDefaultTradeStore } from '@/lib/trade/adapters/tradeObjectStore';
import { authorizeTrade, tradeErrorResponse } from '../_http';
import { getTradeDocument } from '@/services/trade/tradeDocQuery';
import { deleteTradeDocument } from '@/services/trade/tradeDocDelete';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const { id } = await params;
    const res = await getTradeDocument(getAdminDb(), auth, id);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const store = createDefaultTradeStore();
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const { id } = await params;
    const res = await deleteTradeDocument(getAdminDb(), auth, id, { store });
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
