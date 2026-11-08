import type { PoolClient } from 'pg';
import type { z } from 'zod';
import type { budgetWriteSchema } from './schema';
import { financeRecord, financeScope, permission, reject, type FinanceContext } from '@/server/finance/w4/schema';
import { lockFinancePeriods } from '@/server/finance/w4/period';
import { assertApproval } from '@/server/finance/w4/confirm';

import { HttpError } from '../../http/errors';
import type { ControlMode } from './calc';
import type { BudgetData, BudgetHeader, BudgetLine, BudgetPeriod } from './types';
import { loadSources } from './loadSources';

export async function manageBudget(ctx: FinanceContext, input: z.infer<typeof budgetWriteSchema>) {
  await lockFinancePeriods(ctx.client);
  if (input.action === 'CREATE') {
    await permission(ctx, 'create', 'budget');
    const scope = await financeScope(ctx);
    const year = await ctx.client.query(`SELECT starts_on::text FROM app.fiscal_year
      WHERE company_id=$1 AND id=$2 AND status='OPEN' AND cancelled_at IS NULL
      AND (branch_id IS NULL OR branch_id=$3) FOR SHARE`, [ctx.companyId, input.fiscal_year_id, scope.branch]);
    if (!year.rows[0]) reject('YEAR_CLOSED');
    const numberRow = await ctx.client.query<{ number: string }>(
      "SELECT app.next_document_no('BUD',$1,$2::date) AS number", [scope.taxUnit, year.rows[0].starts_on]);
    const number = numberRow.rows[0].number;
    const result = await ctx.client.query(`INSERT INTO app.budget
      (company_id,branch_id,tax_unit_id,document_no,version_no,fiscal_year_id,control_mode,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,status,row_version::text`,
    [ctx.companyId, scope.branch, scope.taxUnit, number, input.version_no,
      input.fiscal_year_id, input.control_mode, ctx.memberId]);
    return result.rows[0];
  }
  await ctx.client.query("SELECT pg_advisory_xact_lock(hashtextextended('budget:' || $1::text || ':' || $2::text,0))",
    [ctx.companyId, input.budget_id]);
  const budget = await financeRecord(ctx, 'budget', input.budget_id, 'fiscal_year_id,status');
  await permission(ctx, input.action === 'APPROVE' ? 'approve' : 'update', 'budget', budget.branch_id);
  if (budget.row_version !== input.row_version) reject('STALE_VERSION');
  if (budget.status !== (input.action === 'APPROVE' ? 'SUBMITTED' : 'DRAFT')) reject('BUDGET_IMMUTABLE');
  if (input.action === 'SAVE') {
    for (const line of input.lines) {
      const valid = await ctx.client.query(`SELECT a.id FROM app.account a
        JOIN app.accounting_period p ON p.company_id=a.company_id AND p.fiscal_year_id=$3 AND p.period_no=$4
        JOIN app.fiscal_year y ON y.company_id=p.company_id AND y.id=p.fiscal_year_id
        LEFT JOIN app.accounting_dimension d ON d.company_id=a.company_id AND d.id=$5
        WHERE a.company_id=$1 AND a.id=$2 AND a.account_type='EXPENSE' AND a.status='ACTIVE'
          AND a.cancelled_at IS NULL AND a.valid_from<=p.starts_on AND (a.valid_to IS NULL OR a.valid_to>=p.ends_on)
          AND (a.branch_id IS NULL OR a.branch_id=$6) AND p.status='OPEN' AND y.status='OPEN'
          AND p.cancelled_at IS NULL AND y.cancelled_at IS NULL
          AND ($5::uuid IS NULL OR (d.id IS NOT NULL AND d.cancelled_at IS NULL
            AND d.valid_from<=p.starts_on AND (d.valid_to IS NULL OR d.valid_to>=p.ends_on)
            AND (d.branch_id IS NULL OR d.branch_id=$6))) FOR SHARE OF a,p,y`,
      [ctx.companyId, line.account_id, budget.fiscal_year_id, line.period_no, line.dimension_id ?? null, budget.branch_id]);
      if (valid.rows.length !== 1) reject('INVALID_BUDGET_LINE', 400);
    }
    await ctx.client.query(`UPDATE app.budget_line SET cancelled_at=clock_timestamp(),cancelled_by=$3,
      cancel_reason='budget-replaced' WHERE company_id=$1 AND budget_id=$2 AND cancelled_at IS NULL`,
    [ctx.companyId, budget.id, ctx.memberId]);
    for (const line of input.lines) {
      const updated = await ctx.client.query(`UPDATE app.budget_line SET amount_krw=$6,cancelled_at=NULL,
        cancelled_by=NULL,cancel_reason=NULL,updated_by=$7 WHERE company_id=$1 AND budget_id=$2
        AND account_id=$3 AND dimension_id IS NOT DISTINCT FROM $4::uuid AND period_no=$5 RETURNING id`,
      [ctx.companyId, budget.id, line.account_id, line.dimension_id ?? null, line.period_no, line.amount_krw, ctx.memberId]);
      if (updated.rowCount! > 1) reject('DUPLICATE_BUDGET_LINE');
      if (!updated.rowCount) await ctx.client.query(`INSERT INTO app.budget_line
        (company_id,branch_id,tax_unit_id,budget_id,account_id,dimension_id,period_no,amount_krw,created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [ctx.companyId, budget.branch_id, budget.tax_unit_id,
        budget.id, line.account_id, line.dimension_id ?? null, line.period_no, line.amount_krw, ctx.memberId]);
    }
    await ctx.client.query('UPDATE app.budget SET control_mode=$3,updated_by=$4 WHERE company_id=$1 AND id=$2',
      [ctx.companyId, budget.id, input.control_mode, ctx.memberId]);
  } else {
    const count = await ctx.client.query('SELECT id FROM app.budget_line WHERE company_id=$1 AND budget_id=$2 AND cancelled_at IS NULL',
      [ctx.companyId, budget.id]);
    if (!count.rowCount) reject('EMPTY_BUDGET');
    if (input.action === 'APPROVE') await assertApproval({ ...ctx, branchId: budget.branch_id }, budget.id, 'budget');
    await ctx.client.query('UPDATE app.budget SET status=$3,updated_by=$4 WHERE company_id=$1 AND id=$2',
      [ctx.companyId, budget.id, input.action === 'APPROVE' ? 'ACTIVE' : 'SUBMITTED', ctx.memberId]);
  }
  return financeRecord(ctx, 'budget', budget.id, 'status,control_mode');
}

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
