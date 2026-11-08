import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { serializeBigInt } from '@/server/engines/withholding/dbHelpers';

const GetYearEndQuerySchema = z.object({
  tax_year: z.coerce.number().int().optional(),
  employee_id: z.string().uuid().optional(),
  status: z.string().optional(),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'year_end_settlement',
  requireMfa: true,
  schema: GetYearEndQuerySchema,
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const conditions: string[] = ['s.company_id = $1', 's.cancelled_at IS NULL'];
    const params: any[] = [companyId];

    if (input.tax_year) {
      params.push(input.tax_year);
      conditions.push(`s.tax_year = $${params.length}`);
    }
    if (input.employee_id) {
      params.push(input.employee_id);
      conditions.push(`s.employee_id = $${params.length}`);
    }
    if (input.status) {
      params.push(input.status);
      conditions.push(`s.status = $${params.length}`);
    }

    const query = `
      SELECT s.id, s.tax_year, s.employee_id, s.status,
             s.settlement_amount_krw, s.input_snapshot, s.result_snapshot,
             s.created_at, s.updated_at, e.name as employee_name
      FROM app.year_end_settlement s
      LEFT JOIN app.employee e ON e.id = s.employee_id AND e.company_id = s.company_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY s.tax_year DESC, s.created_at DESC
      LIMIT 100
    `;

    const res = await client.query(query, params);
    return {
      success: true,
      count: res.rows.length,
      rows: res.rows.map((row) => ({
        ...row,
        settlement_amount_krw: serializeBigInt(BigInt(row.settlement_amount_krw || 0)),
      })),
    };
  },
});
