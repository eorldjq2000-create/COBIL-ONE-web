import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { createDefaultTradeStore } from '@/lib/trade/adapters/tradeObjectStore';
import { createDefaultTradeEngines } from '@/services/trade/tradeEngines';
import { extractDocument } from '@/services/trade/tradeExtract';
import fieldTrust from '@/lib/trade/fieldTrust.json';
import { authorizeTrade, tradeErrorResponse } from '../../_http';

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const auth = await authorizeTrade(req);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const store = createDefaultTradeStore();
    const db = getAdminDb();
    const { extractor } = createDefaultTradeEngines(db);
    const { id } = await params;

    const res = await extractDocument(db, auth, id, {
      store,
      extractor,
      trust: fieldTrust as any,
    });

    return NextResponse.json(res.body, { status: res.status });
  } catch (err) {
    return tradeErrorResponse(err);
  }
}
