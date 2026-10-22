import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authorizeTrade, readJsonBody, tradeErrorResponse } from '../documents/_http';
import { listLettersOfCredit } from '@/services/trade/lcList';
import { createLetterOfCredit } from '@/services/trade/lcCreate';

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) return auth;

    const res = await listLettersOfCredit(getAdminDb(), auth);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) return auth;

    const body = await readJsonBody(req, 16384);
    const idemHeader = req.headers.get('idempotency-key');
    const res = await createLetterOfCredit(getAdminDb(), auth, body, idemHeader);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
