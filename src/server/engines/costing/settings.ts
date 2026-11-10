import type { Client, PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { settingsSchema, type CostSettings } from './schema';

export interface SaveSettingsOptions {
  effectiveFrom?: string;
  effectiveTo?: string | null;
  updatedBy?: string;
}

export async function saveCostSettings(
  client: PoolClient | Client,
  companyId: string,
  branchId: string | null,
  settings: CostSettings,
  options: SaveSettingsOptions = {}
) {
  const parsed = settingsSchema.safeParse(settings);
  if (!parsed.success) {
    throw new HttpError(400, 'COSTING_SETTINGS_INVALID', '원가 기준 설정 형식이 올바르지 않습니다');
  }

  const effectiveFrom = options.effectiveFrom ?? new Date().toISOString();
  const effectiveTo = options.effectiveTo ?? null;

  const existing = await client.query<{ id: string }>(
    `SELECT id FROM app.company_setting
     WHERE company_id=$1 AND setting_key='costing'
     AND branch_id IS NOT DISTINCT FROM $2::uuid
     AND cancelled_at IS NULL
     ORDER BY effective_from DESC LIMIT 1`,
    [companyId, branchId]
  );

  if (existing.rows.length > 0) {
    const res = await client.query(
      `UPDATE app.company_setting
       SET value=$2, effective_from=$3::timestamptz, effective_to=$4::timestamptz,
           updated_at=clock_timestamp(), updated_by=$5
       WHERE id=$1
       RETURNING id, setting_key, value, effective_from::text, effective_to::text`,
      [existing.rows[0].id, JSON.stringify(parsed.data), effectiveFrom, effectiveTo, options.updatedBy ?? null]
    );
    return res.rows[0];
  }

  const res = await client.query(
    `INSERT INTO app.company_setting
     (company_id, branch_id, setting_key, value, effective_from, effective_to, created_by, updated_by)
     VALUES ($1, $2, 'costing', $3, $4::timestamptz, $5::timestamptz, $6, $6)
     RETURNING id, setting_key, value, effective_from::text, effective_to::text`,
    [companyId, branchId, JSON.stringify(parsed.data), effectiveFrom, effectiveTo, options.updatedBy ?? null]
  );
  return res.rows[0];
}

export async function getCostSettings(
  client: PoolClient | Client,
  companyId: string,
  branchId: string | null
): Promise<CostSettings | null> {
  const res = await client.query<{ value: unknown }>(
    `SELECT value FROM app.company_setting
     WHERE company_id=$1 AND setting_key='costing'
     AND branch_id IS NOT DISTINCT FROM $2::uuid
     AND cancelled_at IS NULL
     ORDER BY effective_from DESC LIMIT 1`,
    [companyId, branchId]
  );
  if (!res.rows.length) return null;
  const parsed = settingsSchema.safeParse(res.rows[0].value);
  return parsed.success ? parsed.data : null;
}
