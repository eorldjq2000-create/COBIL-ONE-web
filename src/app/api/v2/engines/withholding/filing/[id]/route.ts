import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { serializeBigInt } from '@/server/engines/withholding/dbHelpers';

const getFilingDetail = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'withholding_filing',
  readOnly: true,
  requireMfa: true,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const { id } = params as { id: string };

    const res = await client.query(
      `SELECT id, document_no, period_month, status,
              total_paid_krw, income_tax_krw, local_tax_krw,
              input_snapshot, result_snapshot, created_at, updated_at
       FROM app.withholding_filing
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, id]
    );

    if (res.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '해당 원천세 신고 내역을 찾을 수 없습니다');
    }

    const row = res.rows[0];
    return {
      success: true,
      data: {
        ...row,
        period_month: typeof row.period_month === 'string'
          ? row.period_month.slice(0, 7)
          : row.period_month.toISOString().slice(0, 7),
        total_paid_krw: serializeBigInt(BigInt(row.total_paid_krw || 0)),
        income_tax_krw: serializeBigInt(BigInt(row.income_tax_krw || 0)),
        local_tax_krw: serializeBigInt(BigInt(row.local_tax_krw || 0)),
      },
    };
  },
});

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  await context.params;
  return getFilingDetail(req, context);
}
