import type { PoolClient } from 'pg';
import { z } from 'zod';

export const monthLockQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
}).strict();

export const monthLockWriteSchema = monthLockQuerySchema.extend({
  locked: z.boolean(),
  reason: z.string().trim().min(1).max(500).optional(),
}).strict();

export interface MonthLockRecord {
  month: string;
  locked: boolean;
  locked_at: string | null;
  locked_by: string | null;
  unlock_reason?: string | null;
}

export async function getMonthLock(
  client: PoolClient,
  companyId: string,
  month: string
): Promise<MonthLockRecord> {
  const res = await client.query<{
    is_locked: boolean; locked_at: Date | string | null; locked_by: string | null; cancel_reason: string | null;
  }>(
    `SELECT is_locked, locked_at, locked_by, cancel_reason
     FROM app.module_closing_lock
     WHERE company_id = $1 AND module_type = 'ACCOUNTING'
       AND lock_year_month = ($2 || '-01')::date AND cancelled_at IS NULL`,
    [companyId, month]
  );
  if (res.rows.length === 0) {
    return { month, locked: false, locked_at: null, locked_by: null, unlock_reason: null };
  }
  const row = res.rows[0];
  const lockedAt = row.locked_at
    ? (row.locked_at instanceof Date ? row.locked_at.toISOString() : new Date(row.locked_at).toISOString())
    : null;
  return {
    month,
    locked: Boolean(row.is_locked),
    locked_at: lockedAt,
    locked_by: row.locked_by ?? null,
    unlock_reason: row.is_locked ? null : (row.cancel_reason ?? null),
  };
}

export async function setMonthLock(
  client: PoolClient,
  companyId: string,
  memberId: string,
  month: string,
  locked: boolean,
  reason?: string
): Promise<MonthLockRecord> {
  await client.query(
    `INSERT INTO app.module_closing_lock (
       company_id, created_by, module_type, lock_year_month, is_locked, locked_at, locked_by, cancel_reason
     ) VALUES ($1, $2, 'ACCOUNTING', ($3 || '-01')::date, $4, clock_timestamp(), $2, CASE WHEN $4 THEN NULL ELSE $5 END)
     ON CONFLICT (company_id, module_type, lock_year_month) DO UPDATE SET
       is_locked = EXCLUDED.is_locked,
       locked_at = CASE WHEN EXCLUDED.is_locked THEN clock_timestamp() ELSE app.module_closing_lock.locked_at END,
       locked_by = CASE WHEN EXCLUDED.is_locked THEN EXCLUDED.locked_by ELSE app.module_closing_lock.locked_by END,
       updated_at = clock_timestamp(),
       updated_by = $2,
       cancelled_at = NULL,
       cancelled_by = NULL,
       cancel_reason = CASE WHEN EXCLUDED.is_locked THEN NULL ELSE COALESCE($5, app.module_closing_lock.cancel_reason) END`,
    [companyId, memberId, month, locked, reason ?? null]
  );
  return getMonthLock(client, companyId, month);
}
