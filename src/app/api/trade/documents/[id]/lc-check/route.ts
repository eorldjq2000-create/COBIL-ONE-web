import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authorizeTrade, readJsonBody, tradeErrorResponse } from '../../_http';
import { lcCheckDocument } from '@/services/trade/tradeLcCheck';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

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
    const rawSave = req.nextUrl.searchParams.get('save');
    let save = false;
    if (rawSave === null) {
      save = false;
    } else if (rawSave === '1') {
      save = true;
    } else {
      throw new TradeDocError('INVALID_INPUT');
    }

    const body = await readJsonBody(req, 16384);
    const res = await lcCheckDocument(getAdminDb(), auth, id, body, save);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
