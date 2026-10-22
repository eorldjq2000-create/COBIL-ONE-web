import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authorizeTrade, readJsonBody, tradeErrorResponse } from '../../documents/_http';
import { updateLetterOfCredit } from '@/services/trade/lcUpdate';
import { deleteLetterOfCredit } from '@/services/trade/lcDelete';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonBody(req, 16384);
    const p = await params;
    const res = await updateLetterOfCredit(getAdminDb(), auth, p.id, body);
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
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) return auth;

    const p = await params;
    const res = await deleteLetterOfCredit(getAdminDb(), auth, p.id);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
