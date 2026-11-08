import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';

export const ALLOWED_EXPORT_TABLES = [
  'party',
  'item',
  'sales_order',
  'shipment',
  'journal_entry',
  'journal_line',
  'stock_balance',
] as const;

const CreateExportSchema = z.object({
  scope: z.object({
    tables: z.array(z.enum(ALLOWED_EXPORT_TABLES)).min(1),
  }),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'data_export',
  requireMfa: true,
  schema: CreateExportSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, user_id, input } = ctx;
    const exportId = crypto.randomUUID();

    const insertRes = await client.query(
      `INSERT INTO app.data_export_job (
        id, company_id, branch_id, requested_by, scope, requested_at, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp(), 'REQUESTED')
      RETURNING *`,
      [exportId, companyId, branchId, user_id, JSON.stringify(input.scope)]
    );

    return {
      export_job: insertRes.rows[0],
    };
  },
});
