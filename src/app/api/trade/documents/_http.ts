import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { TradeDocError, TRADE_ERROR_MESSAGES } from '@/lib/trade/tradeDocModel';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';

export async function authorizeTrade(
  req: NextRequest
): Promise<{ uid: string; userData: any } | NextResponse> {
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData || !auth.userData.company_code) {
    return NextResponse.json(
      { error: TRADE_ERROR_MESSAGES.UNAUTHORIZED, code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }
  return { uid: auth.uid, userData: auth.userData };
}

export function tradeErrorResponse(err: unknown): NextResponse {
  if (err instanceof TradeDocError) {
    const headers: Record<string, string> = {};
    if (err.status === 429 && err.retryAfterSec !== null) {
      headers['Retry-After'] = String(err.retryAfterSec);
    }
    return NextResponse.json(
      { ...(err.detail ?? {}), error: err.message, code: err.code },
      { status: err.status, headers }
    );
  }

  if (err instanceof TradeAdapterError) {
    if (err.code === 'TRADE_STORAGE_NOT_CONFIGURED') {
      return NextResponse.json(
        {
          error: TRADE_ERROR_MESSAGES.TRADE_STORAGE_NOT_CONFIGURED,
          code: 'TRADE_STORAGE_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: TRADE_ERROR_MESSAGES.STORE_ERROR, code: 'STORE_ERROR' },
      { status: 502 }
    );
  }

  const anyErr = err as Record<string, unknown> | null;
  if (anyErr?.code === 'INSUFFICIENT_TOKENS') {
    return NextResponse.json(
      {
        error: TRADE_ERROR_MESSAGES.INSUFFICIENT_TOKENS,
        code: 'INSUFFICIENT_TOKENS',
      },
      { status: 402 }
    );
  }

  return NextResponse.json(
    {
      error: '요청 처리 중 오류가 발생했습니다.',
      code: 'INTERNAL_SERVER_ERROR',
    },
    { status: 500 }
  );
}

export async function readJsonBody(
  req: NextRequest,
  maxBytes: number
): Promise<unknown> {
  const raw = await req.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new TradeDocError('PAYLOAD_TOO_LARGE');
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new TradeDocError('INVALID_JSON');
  }
}
