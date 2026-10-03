import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';

export function apiError(error: unknown, fallbackMessage = '서버 오류가 발생했습니다.', status = 500) {
  console.error('[API Error]', error);
  if (status >= 500) {
    Sentry.captureException(error);
  }
  // 4xx는 이미 의도적으로 만든 사용자용 메시지이므로 그대로 노출, 500만 마스킹
  if (status < 500) {
    const message = error instanceof Error ? error.message : fallbackMessage;
    return NextResponse.json({ error: message }, { status });
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
