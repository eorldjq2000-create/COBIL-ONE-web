import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { ControlMode } from './calc';
import type { BudgetData, BudgetHeader, BudgetLine, BudgetPeriod } from './types';
import { loadSources } from './loadSources';

export async function requireBudgetPermission(client: PoolClient, action: 'read' | 'approve', branchId: string | null) {
  const result = await client.query<{ allowed: boolean }>(
    `SELECT app.can(app.current_actor_id(), $1,
       jsonb_build_object('type','budget_snapshot','branch_id',$2::uuid)) AS allowed`, [action, branchId]);
  if (!result.rows[0]?.allowed) throw new HttpError(403, 'FORBIDDEN', '예산 처리 권한이 없습니다');
}

export async function loadBudget(client: PoolClient, companyId: string, budgetId: string, periodNo: number,
  action: 'read' | 'approve'): Promise<BudgetData> {
  if (action === 'approve') {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('budget:' || $1::text || ':' || $2::text, 0))",
      [companyId, budgetId]);
  }
  const found = await client.query<BudgetHeader>(
    `SELECT id, branch_id, tax_unit_id, fiscal_year_id, control_mode, status FROM app.budget
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL ${action === 'approve' ? 'FOR UPDATE' : ''}`,
    [companyId, budgetId]);
  const header = found.rows[0];
  if (!header) throw new HttpError(404, 'BUDGET_NOT_FOUND', '예산을 찾을 수 없습니다');
  await requireBudgetPermission(client, action, header.branch_id);
  if (!header.branch_id) {
    const scope = await client.query<{ wide: boolean }>('SELECT app.current_company_wide() AS wide');
    if (!scope.rows[0]?.wide) throw new HttpError(403, 'FORBIDDEN', '전사 예산 조회 권한이 필요합니다');
  }
  if (!['APPROVED', 'ACTIVE'].includes(header.status)) {
    throw new HttpError(409, 'BUDGET_NOT_OPEN', '승인 또는 활성 상태의 예산만 계산할 수 있습니다');
  }
  const periods = await client.query<BudgetPeriod>(
    `SELECT p.period_no, p.starts_on::text, p.ends_on::text, p.status
     FROM app.accounting_period p JOIN app.fiscal_year fy
       ON fy.company_id = p.company_id AND fy.id = p.fiscal_year_id
     WHERE p.company_id = $1 AND p.fiscal_year_id = $2 AND p.period_no = $3
       AND p.cancelled_at IS NULL AND fy.cancelled_at IS NULL AND fy.status = 'OPEN'
       AND p.starts_on >= fy.starts_on AND p.ends_on <= fy.ends_on`,
    [companyId, header.fiscal_year_id, periodNo]);
  const period = periods.rows[0];
  if (!period || period.status !== 'OPEN') {
    throw new HttpError(409, 'PERIOD_NOT_OPEN', '회계기간이 없거나 마감되었습니다');
  }
  const closing = await client.query(
    `SELECT 1 FROM app.module_closing_lock WHERE company_id = $1 AND module_type = 'ACCOUNTING'
     AND is_locked AND cancelled_at IS NULL AND lock_year_month <= $3::date
     AND (lock_year_month + interval '1 month')::date > $2::date`,
    [companyId, period.starts_on, period.ends_on]);
  if (closing.rowCount) throw new HttpError(409, 'PERIOD_CLOSED', '마감된 기간은 다시 계산할 수 없습니다');
  const lines = await client.query<BudgetLine & { valid_account: boolean }>(
    `SELECT l.id, l.account_id, l.dimension_id, l.amount_krw::text, a.id IS NOT NULL AS valid_account
     FROM app.budget_line l LEFT JOIN app.account a
       ON a.company_id = l.company_id AND a.id = l.account_id AND a.account_type = 'EXPENSE'
     WHERE l.company_id = $1 AND l.budget_id = $2 AND l.period_no = $3
       AND l.cancelled_at IS NULL ORDER BY l.id`, [companyId, budgetId, periodNo]);
  if (!lines.rows.length || lines.rows.some(line => !line.valid_account)) {
    throw new HttpError(409, 'INVALID_BUDGET_LINES', '기간별 예산 계정과 배정액을 확인해 주세요');
  }
  const setting = await client.query<{ value: unknown }>(
    `SELECT value FROM app.company_setting WHERE company_id = $1 AND setting_key = 'budget_control'
     AND branch_id IS NULL AND cancelled_at IS NULL AND effective_from <= clock_timestamp()
     AND (effective_to IS NULL OR effective_to > clock_timestamp()) ORDER BY effective_from DESC LIMIT 1`, [companyId]);
  const raw = setting.rows.length ? setting.rows[0].value : header.control_mode;
  const controlMode = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!['NONE', 'WARN', 'BLOCK'].includes(controlMode)) {
    throw new HttpError(409, 'INVALID_BUDGET_POLICY', '회사의 예산 통제 설정을 확인해 주세요');
  }
  return { header, period, lines: lines.rows, controlMode: controlMode as ControlMode,
    sources: await loadSources(client, companyId, header.branch_id) };
}
