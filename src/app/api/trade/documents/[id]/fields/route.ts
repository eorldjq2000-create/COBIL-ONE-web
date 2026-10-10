import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authorizeTrade, readJsonBody, tradeErrorResponse } from '../../_http';
import { patchTradeFields } from '@/services/trade/tradeFieldsPatch';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const { id } = await params;
    const body = await readJsonBody(req, 65536);
    const res = await patchTradeFields(getAdminDb(), auth, id, body);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
