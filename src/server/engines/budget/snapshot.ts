import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { todayKst } from '../../time/kstDate';
import type { BudgetData } from './types';
import type { BudgetCalculation } from './calcLines';
import { requireBudgetPermission } from './loadBudget';

export async function writeSnapshot(client: PoolClient, companyId: string, data: BudgetData,
  result: BudgetCalculation, expenseClaimId: string | null = null) {
  const document = await client.query<{ document_no: string }>(
    "SELECT app.next_document_no('BGT', $1::uuid, $2::date) AS document_no",
    [data.header.tax_unit_id, todayKst()]);
  const inserted = await client.query<{ id: string; document_no: string; status: string; kind: string }>(
    `INSERT INTO app.budget_snapshot (company_id,branch_id,tax_unit_id,budget_id,period_no,
       document_no,kind,expense_claim_id,starts_on,ends_on,control_mode,
       allocated_amount_krw,actual_amount_krw,remaining_amount_krw,allowed,results)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb)
     RETURNING id, document_no, status, kind`,
    [companyId, data.header.branch_id, data.header.tax_unit_id, data.header.id, data.period.period_no,
      document.rows[0].document_no, expenseClaimId ? 'APPROVAL_CHECK' : 'RUN', expenseClaimId,
      data.period.starts_on, data.period.ends_on, data.controlMode, result.summary.allocated_krw,
      result.summary.actual_krw, result.summary.remaining_krw, result.allowed, JSON.stringify(result)]);
  return { snapshot: inserted.rows[0], written_rows: inserted.rowCount, line_count: result.lines.length,
    starts_on: data.period.starts_on, ends_on: data.period.ends_on,
    control_mode: data.controlMode, ...result };
}

export async function readSnapshot(client: PoolClient, companyId: string, id: string) {
  const result = await client.query(
    `SELECT id,branch_id,budget_id,period_no,document_no,kind,expense_claim_id,status,
       starts_on::text,ends_on::text,control_mode,allocated_amount_krw::text,
       actual_amount_krw::text,remaining_amount_krw::text,allowed,results,
       to_char(created_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD"T"HH24:MI:SS.US') || '+09:00' AS created_at
     FROM app.budget_snapshot WHERE company_id=$1 AND id=$2`, [companyId, id]);
  const snapshot = result.rows[0];
  if (!snapshot) throw new HttpError(404, 'SNAPSHOT_NOT_FOUND', '예산 계산 결과를 찾을 수 없습니다');
  await requireBudgetPermission(client, 'read', snapshot.branch_id);
  return { snapshot };
}
