import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { createDefaultTradeStore } from '@/lib/trade/adapters/tradeObjectStore';
import { authorizeTrade, tradeErrorResponse } from '../../_http';
import { confirmUploaded } from '@/services/trade/tradeDocUploaded';

export const maxDuration = 60;

export async function POST(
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
    const res = await confirmUploaded(getAdminDb(), auth, id, { store });

    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
