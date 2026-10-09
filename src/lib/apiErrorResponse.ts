import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';

export function apiError(error: unknown, fallbackMessage = '서버 오류가 발생했습니다.', status = 500) {
  const isLotGuard = (error as any)?.name === 'LotGuardError' ||
    (typeof (error as any)?.code === 'string' && (error as any).code.startsWith('LOT_'));
  const effectiveStatus = isLotGuard ? ((error as any).status || 409) : status;

  console.error('[API Error]', error);
  if (effectiveStatus >= 500) {
    Sentry.captureException(error);
  }
  if (isLotGuard) {
    const code = (error as any).code || 'LOT_ERROR';
    const detail = (error as any).detail;
    return NextResponse.json({
      error: code,
      code,
      ...(detail !== undefined ? { detail } : {}),
    }, { status: effectiveStatus });
  }
  // 4xx는 이미 의도적으로 만든 사용자용 메시지이므로 그대로 노출, 500만 마스킹
  if (effectiveStatus < 500) {
    const message = error instanceof Error ? error.message : fallbackMessage;
    return NextResponse.json({ error: message }, { status: effectiveStatus });
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
