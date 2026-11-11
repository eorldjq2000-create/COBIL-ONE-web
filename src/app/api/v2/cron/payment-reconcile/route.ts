import { requireCronSecret } from '@/server/cron/requireCronSecret';
import { reconcilePendingPayments } from '@/server/billing/payments/reconcile';
import { HttpError, formatErrorResponse } from '@/server/http/errors';

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  CRON_NOT_CONFIGURED: '예약 실행 설정이 없습니다',
  UNAUTHORIZED: '인증에 실패했습니다',
};

export async function POST(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);
    const summary = await reconcilePendingPayments();
    return Response.json(summary, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      if (Object.hasOwn(ERROR_MESSAGES, err.code)) {
        return formatErrorResponse(err.status, err.code, ERROR_MESSAGES[err.code]);
      }
      return formatErrorResponse(500, 'INTERNAL', '처리 중 오류가 발생했습니다');
    }
    return formatErrorResponse(500, 'INTERNAL', '처리 중 오류가 발생했습니다');
  }
}
