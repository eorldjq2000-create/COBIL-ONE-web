import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';

const QuerySchema = z.object({
  fixed_asset_id: z.string().uuid().optional(),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'depreciation_schedule',
  readOnly: true,
  schema: QuerySchema,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    if (input.fixed_asset_id) {
      const res = await client.query(
        `SELECT id, fixed_asset_id, to_char(posting_date, 'YYYY-MM-DD') AS posting_date,
                amount_krw, book_value_after_krw, status, journal_entry_id
         FROM app.depreciation_schedule
         WHERE company_id = $1 AND fixed_asset_id = $2
         ORDER BY posting_date ASC`,
        [companyId, input.fixed_asset_id]
      );
      return { schedules: res.rows };
    }
    const res = await client.query(
      `SELECT id, fixed_asset_id, to_char(posting_date, 'YYYY-MM-DD') AS posting_date,
              amount_krw, book_value_after_krw, status, journal_entry_id
       FROM app.depreciation_schedule
       WHERE company_id = $1
       ORDER BY posting_date ASC
       LIMIT 100`,
      [companyId]
    );
    return { schedules: res.rows };
  },
});
