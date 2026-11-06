import { requireCronSecret } from '@/server/cron/requireCronSecret';
import { dispatchRealtimeSignals } from '@/server/realtime/dispatch';
import { HttpError, formatErrorResponse } from '@/server/http/errors';

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  CRON_NOT_CONFIGURED: '예약 실행 설정이 없습니다',
  UNAUTHORIZED: '인증에 실패했습니다',
};

export async function POST(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);

    const url = new URL(req.url);
    const limitParam = url.searchParams.get('limit');
    const limit = limitParam ? parseInt(limitParam, 10) : 100;

    const result = await dispatchRealtimeSignals(limit);
    return Response.json(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      if (Object.hasOwn(ERROR_MESSAGES, err.code)) {
        return formatErrorResponse(err.status, err.code, ERROR_MESSAGES[err.code]);
      }
      return formatErrorResponse(500, 'INTERNAL', '처리 중 오류가 발생했습니다');
    }
    // 내부 에러 원문을 노출하지 않음
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
  }
}
