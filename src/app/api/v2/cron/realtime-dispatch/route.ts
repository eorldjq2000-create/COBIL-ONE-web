import { requireCronSecret } from '@/server/cron/requireCronSecret';
import { dispatchRealtimeSignals } from '@/server/realtime/dispatch';
import { HttpError, formatErrorResponse } from '@/server/http/errors';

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
      return formatErrorResponse(err.status, err.code, err.message);
    }
    // 내부 에러 원문을 노출하지 않음
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
  }
}
