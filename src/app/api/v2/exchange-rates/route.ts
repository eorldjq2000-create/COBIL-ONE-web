import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

const querySchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'exchange_rate',
  readOnly: true,
  schema: querySchema,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const { currency, date } = input as z.infer<typeof querySchema>;

    const res = await client.query(
      `SELECT from_currency, to_currency, rate,
              to_char(rate_date, 'YYYY-MM-DD') as rate_date,
              source
       FROM app.exchange_rate_snapshot
       WHERE company_id = $1
         AND from_currency = $2
         AND to_currency = 'KRW'
         AND rate_date <= $3::date
       ORDER BY rate_date DESC
       LIMIT 1`,
      [companyId, currency, date]
    );

    if (res.rows.length === 0) {
      throw new HttpError(404, 'RATE_NOT_FOUND', '해당 기준일 이전의 환율을 찾을 수 없습니다');
    }

    const row = res.rows[0];
    const rateDateStr = String(row.rate_date);
    const targetTime = new Date(`${date}T00:00:00Z`).getTime();
    const rateTime = new Date(`${rateDateStr}T00:00:00Z`).getTime();

    const diffDays = Math.round((targetTime - rateTime) / (1000 * 60 * 60 * 24));
    if (diffDays > 7) {
      throw new HttpError(404, 'RATE_NOT_FOUND', '7일보다 오래된 환율 정보입니다');
    }

    return {
      currency: row.from_currency,
      rate: String(row.rate),
      rate_date: rateDateStr,
      source: row.source,
    };
  },
});
