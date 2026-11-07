import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { FORMULA_VERSION, settingsSchema, type CostSettings } from './schema';
import type { Opening } from './types';

export function conflict(code: string): never {
  throw new HttpError(409, code, '원가 계산 입력 또는 기간 상태를 확인해 주세요');
}

export async function periodDates(client: PoolClient, month: string) {
  const { rows } = await client.query<{ start: string; end: string }>(`SELECT $1::date::text AS start,
    ($1::date+interval '1 month'-interval '1 day')::date::text AS end`, [`${month}-01`]);
  return rows[0];
}

export async function readSettings(client: PoolClient, company: string, branch: string | null,
  start: string): Promise<CostSettings> {
  const result = await client.query(`SELECT value,branch_id,
    effective_from <= ($3::date::timestamp AT TIME ZONE 'Asia/Seoul') AS starts_on_time,
    (effective_to IS NULL OR effective_to >= (($3::date+interval '1 month') AT TIME ZONE 'Asia/Seoul')) AS covers_end
    FROM app.company_setting
    WHERE company_id=$1 AND setting_key='costing' AND cancelled_at IS NULL
    AND ($2::uuid IS NULL OR branch_id IS NULL OR branch_id=$2)
    AND effective_from < (($3::date+interval '1 month') AT TIME ZONE 'Asia/Seoul')
    AND (effective_to IS NULL OR effective_to > ($3::date::timestamp AT TIME ZONE 'Asia/Seoul'))
    ORDER BY (branch_id IS NOT NULL) DESC,effective_from DESC`, [company, branch, start]);
  if (!result.rows.length) conflict('COSTING_SETTINGS_REQUIRED');
  const scoped = result.rows.filter((row) => row.branch_id !== null);
  if (branch === null && scoped.length) conflict('COSTING_BRANCH_SETTINGS_REQUIRE_BRANCH_RUN');
  const candidates = scoped.length ? scoped : result.rows;
  if (candidates.length !== 1 || !candidates[0].starts_on_time || !candidates[0].covers_end) {
    conflict('COSTING_SETTINGS_PERIOD');
  }
  const parsed = settingsSchema.safeParse(candidates[0].value);
  if (!parsed.success) conflict('COSTING_SETTINGS_INVALID');
  return parsed.data;
}

export async function readOpening(client: PoolClient, company: string, branch: string | null,
  start: string, end: string): Promise<Opening[]> {
  const { rows } = await client.query(`SELECT id,branch_id,period_start::text,period_end::text,formula_version,status
    FROM app.cost_run WHERE company_id=$1 AND cancelled_at IS NULL AND status<>'FAILED'
    AND (branch_id IS NULL OR $2::uuid IS NULL OR branch_id=$2)
    ORDER BY period_start DESC FOR UPDATE`, [company, branch]);
  if (rows.some((row) => row.period_start <= end && row.period_end >= start)) conflict('COSTING_PERIOD_EXISTS');
  const history = rows.filter((row) => row.formula_version === FORMULA_VERSION);
  if (history.some((row) => row.period_start > end)) conflict('COSTING_LATER_PERIOD_EXISTS');
  if (history.some((row) => row.branch_id !== branch)) conflict('COSTING_SCOPE_CHANGED');
  if (!history.length) return [];
  const previous = history[0];
  const next = await client.query(`SELECT ($1::date+1)::text AS day`, [previous.period_end]);
  if (next.rows[0].day !== start || !['CALCULATED', 'POSTED'].includes(previous.status)) {
    conflict('COSTING_PREVIOUS_PERIOD_REQUIRED');
  }
  return (await client.query<Opening>(`SELECT production_order_id,component_type,
    allocation_basis->>'wip_amount_krw' AS wip_amount_krw,allocation_basis
    FROM app.cost_component WHERE company_id=$1 AND cost_run_id=$2 ORDER BY production_order_id,component_type
    FOR UPDATE`, [company, previous.id])).rows;
}
