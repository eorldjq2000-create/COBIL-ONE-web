import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authorizeTrade, readJsonBody, tradeErrorResponse } from '../../_http';
import { voidTradeDocument } from '@/services/trade/tradeDocDelete';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const { id } = await params;
    const body = await readJsonBody(req, 1024);
    const res = await voidTradeDocument(getAdminDb(), auth, id, body);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
