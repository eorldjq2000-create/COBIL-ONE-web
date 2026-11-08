import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { serializeBigInt } from '@/server/engines/withholding/dbHelpers';

const GetFilingQuerySchema = z.object({
  year_month: z.string().optional(),
  status: z.string().optional(),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'withholding_filing',
  requireMfa: true,
  schema: GetFilingQuerySchema,
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const conditions: string[] = ['company_id = $1', 'cancelled_at IS NULL'];
    const params: any[] = [companyId];

    if (input.year_month) {
      params.push(`${input.year_month}-01`);
      conditions.push(`period_month = $${params.length}`);
    }
    if (input.status) {
      params.push(input.status);
      conditions.push(`status = $${params.length}`);
    }

    const query = `
      SELECT id, document_no, period_month, status,
             total_paid_krw, income_tax_krw, local_tax_krw,
             input_snapshot, result_snapshot, created_at, updated_at
      FROM app.withholding_filing
      WHERE ${conditions.join(' AND ')}
      ORDER BY period_month DESC, created_at DESC
      LIMIT 100
    `;

    const res = await client.query(query, params);
    return {
      success: true,
      count: res.rows.length,
      rows: res.rows.map((row) => ({
        ...row,
        period_month: typeof row.period_month === 'string'
          ? row.period_month.slice(0, 7)
          : row.period_month.toISOString().slice(0, 7),
        total_paid_krw: serializeBigInt(BigInt(row.total_paid_krw || 0)),
        income_tax_krw: serializeBigInt(BigInt(row.income_tax_krw || 0)),
        local_tax_krw: serializeBigInt(BigInt(row.local_tax_krw || 0)),
      })),
    };
  },
});
