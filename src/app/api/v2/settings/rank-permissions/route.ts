import type { PoolClient } from 'pg';
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';

const rankMatrixPutSchema = z.object({
  matrix: z.record(z.string(), z.record(z.string(), z.boolean())),
  customRanks: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
}).strict();

async function readSetting(client: PoolClient, companyId: string, key: string) {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM app.company_setting
     WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL
       AND effective_from <= CURRENT_TIMESTAMP
       AND (effective_to IS NULL OR effective_to > CURRENT_TIMESTAMP)
     ORDER BY effective_from DESC, id DESC LIMIT 1`,
    [companyId, key],
  );
  return res.rows[0]?.value ?? null;
}

async function replaceSetting(client: PoolClient, companyId: string, key: string, value: unknown) {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM app.company_setting WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL`,
    [companyId, key],
  );
  for (const row of existing.rows) {
    await client.query(`SELECT app.manage_company_setting('CANCEL', $1, $2, '{}'::jsonb, $3)`, [companyId, key, row.id]);
  }
  await client.query(`SELECT app.manage_company_setting('SET', $1, $2, $3::jsonb)`, [companyId, key, JSON.stringify(value)]);
}

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'company_setting',
  readOnly: true,
  schema: z.object({}).strict(),
  handler: async (ctx) => {
    const matrix = (await readSetting(ctx.client, ctx.companyId, 'rankPermissionMatrix')) ?? {};
    const customRanks = (await readSetting(ctx.client, ctx.companyId, 'customRanks')) ?? null;
    return { matrix, customRanks, migrated: true };
  },
});

export const PUT = defineRoute({
  method: 'PUT',
  action: 'update',
  resourceType: 'company_setting',
  requireMfa: true,
  schema: rankMatrixPutSchema,
  handler: async (ctx) => {
    await replaceSetting(ctx.client, ctx.companyId, 'rankPermissionMatrix', ctx.input.matrix);
    if (ctx.input.customRanks !== undefined) {
      await replaceSetting(ctx.client, ctx.companyId, 'customRanks', ctx.input.customRanks);
    }
    return { ok: true, matrix: ctx.input.matrix, customRanks: ctx.input.customRanks ?? null };
  },
});
