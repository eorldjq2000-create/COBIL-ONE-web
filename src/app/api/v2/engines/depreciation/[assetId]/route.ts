import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

const getHandler = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'depreciation_schedule',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const assetId = params.assetId;

    const assetRes = await client.query(
      `SELECT id, asset_no, name, status, depreciation_method
       FROM app.fixed_asset
       WHERE company_id = $1 AND id = $2`,
      [companyId, assetId]
    );

    if (assetRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '고정자산을 찾을 수 없습니다');
    }

    const schedulesRes = await client.query(
      `SELECT id, fixed_asset_id, to_char(posting_date, 'YYYY-MM-DD') AS posting_date,
              amount_krw, book_value_after_krw, status, journal_entry_id
       FROM app.depreciation_schedule
       WHERE company_id = $1 AND fixed_asset_id = $2
       ORDER BY posting_date ASC`,
      [companyId, assetId]
    );

    return {
      asset: assetRes.rows[0],
      schedules: schedulesRes.rows,
    };
  },
});

export async function GET(
  req: Request,
  context: { params: Promise<{ assetId: string }> }
) {
  await context.params;
  return getHandler(req, context);
}
