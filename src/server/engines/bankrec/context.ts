import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { IdSchema } from './schema';

export type Context = Pick<RouteContext, 'client' | 'companyId' | 'branchId' | 'memberId'>;
export const conflict = () => new HttpError(409, 'BANKREC_CONFLICT', '이미 처리되었거나 대사할 수 없는 상태입니다');
export const notFound = () => new HttpError(404, 'NOT_FOUND', '대상 자료를 찾을 수 없습니다');

export function transactionId(params: Record<string, string>) {
  const parsed = IdSchema.safeParse(params.id);
  if (!parsed.success) throw new HttpError(400, 'INVALID_ID', '식별자를 확인하세요');
  return parsed.data;
}

export async function lockInputs(ctx: Context) {
  // 마감 행이 없는 경우의 동시 INSERT와 반제·역분개 INSERT도 함께 차단한다.
  await ctx.client.query(`LOCK TABLE app.module_closing_lock, app.accounting_period,
    app.fiscal_year, app.open_item_allocation, app.journal_entry IN SHARE MODE`);
}

export async function accountScope(ctx: Context, accountId: string, write = false) {
  const result = await ctx.client.query<{ id: string; branch_id: string | null; currency_code: string; status: string }>(
    `SELECT id,branch_id,currency_code,status FROM app.bank_account
     WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
       AND ($3::uuid IS NULL OR branch_id=$3) ${write ? 'FOR UPDATE' : ''}`,
    [ctx.companyId, accountId, ctx.branchId ?? null]);
  const account = result.rows[0];
  if (!account) throw notFound();
  if (write) {
    const permission = await ctx.client.query<{ allowed: boolean }>(
      `SELECT app.can(app.current_actor_id(),'approve',jsonb_build_object(
        'type','bank_reconciliation','branch_id',$1::uuid)) allowed`, [account.branch_id]);
    if (!permission.rows[0].allowed) throw new HttpError(403, 'FORBIDDEN', '대사 권한이 없습니다');
    if (account.status !== 'ACTIVE' || account.currency_code !== 'KRW') throw conflict();
  }
  return account;
}

export async function assertOpenPeriod(ctx: Context, from: string, to: string, branch: string | null) {
  const result = await ctx.client.query<{ blocked: boolean }>(`SELECT EXISTS (
    SELECT 1 FROM generate_series($2::date,$3::date,interval '1 day') d
    WHERE NOT EXISTS (SELECT 1 FROM app.accounting_period p
      JOIN app.fiscal_year y ON y.company_id=p.company_id AND y.id=p.fiscal_year_id
      WHERE p.company_id=$1 AND d::date BETWEEN p.starts_on AND p.ends_on
        AND d::date BETWEEN y.starts_on AND y.ends_on
        AND p.status='OPEN' AND y.status='OPEN' AND p.cancelled_at IS NULL AND y.cancelled_at IS NULL
        AND (p.branch_id IS NULL OR p.branch_id=$4))
    OR EXISTS (SELECT 1 FROM app.accounting_period p WHERE p.company_id=$1
      AND d::date BETWEEN p.starts_on AND p.ends_on AND p.status='CLOSED' AND p.cancelled_at IS NULL
      AND (p.branch_id IS NULL OR p.branch_id=$4))
    OR EXISTS (SELECT 1 FROM app.module_closing_lock m WHERE m.company_id=$1 AND m.module_type='ACCOUNTING'
      AND m.lock_year_month=date_trunc('month',d)::date AND m.is_locked AND m.cancelled_at IS NULL
      AND (m.branch_id IS NULL OR m.branch_id=$4))) blocked`, [ctx.companyId, from, to, branch]);
  if (result.rows[0].blocked) throw new HttpError(409, 'PERIOD_CLOSED', '마감되었거나 회계기간이 정의되지 않았습니다');
}
