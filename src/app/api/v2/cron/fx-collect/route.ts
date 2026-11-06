import { requireCronSecret } from '@/server/cron/requireCronSecret';
import { fetchKoreaEximRates } from '@/server/fx/koreaExim';
import { getPool } from '@/server/db/pool';
import { HttpError, formatErrorResponse } from '@/server/http/errors';

export async function POST(req: Request): Promise<Response> {
  try {
    requireCronSecret(req);

    const baseUrl = process.env.KOREAEXIM_API_BASE;
    const authKey = process.env.KOREAEXIM_AUTH_KEY;

    if (!baseUrl || !authKey) {
      throw new HttpError(500, 'FX_NOT_CONFIGURED', '수출입은행 API 환경변수가 설정되지 않았습니다');
    }

    const url = new URL(req.url);
    const dateParam = url.searchParams.get('date');
    const todayStr =
      dateParam ||
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());

    // 외부 호출은 트랜잭션 밖에서 수행
    const rates = await fetchKoreaEximRates({ baseUrl, authKey }, todayStr);

    if (rates.length === 0) {
      return Response.json({ stored: 0, reason: 'NO_DATA' }, { status: 200 });
    }

    const pool = getPool();
    const res = await pool.query<{ store_exchange_rates: number }>(
      'SELECT app.store_exchange_rates($1, $2, $3)',
      [todayStr, JSON.stringify(rates), 'KOREAEXIM']
    );

    const stored = res.rows[0]?.store_exchange_rates ?? 0;
    return Response.json({ stored }, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      return formatErrorResponse(err.status, err.code, err.message);
    }
    // 내부 에러 원문을 노출하지 않음
    return formatErrorResponse(500, 'FX_SOURCE_ERROR', '환율 수집 처리 중 오류가 발생했습니다');
  }
}
