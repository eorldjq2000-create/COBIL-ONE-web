import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { serializeBigInt } from '@/server/engines/withholding/dbHelpers';

const getYearEndDetail = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'year_end_settlement',
  readOnly: true,
  requireMfa: true,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const { id } = params as { id: string };

    const res = await client.query(
      `SELECT s.id, s.tax_year, s.employee_id, s.status,
              s.settlement_amount_krw, s.input_snapshot, s.result_snapshot,
              s.created_at, s.updated_at, e.name as employee_name
       FROM app.year_end_settlement s
       LEFT JOIN app.employee e ON e.id = s.employee_id AND e.company_id = s.company_id
       WHERE s.company_id = $1 AND s.id = $2 AND s.cancelled_at IS NULL`,
      [companyId, id]
    );

    if (res.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '해당 연말정산 내역을 찾을 수 없습니다');
    }

    const row = res.rows[0];
    return {
      success: true,
      data: {
        ...row,
        settlement_amount_krw: serializeBigInt(BigInt(row.settlement_amount_krw || 0)),
      },
    };
  },
});

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  await context.params;
  return getYearEndDetail(req, context);
}
