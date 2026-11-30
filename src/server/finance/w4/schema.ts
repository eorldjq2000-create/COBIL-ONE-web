import { z } from 'zod';
import type { RouteContext, RouteDefinition } from '@/server/http/types';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError, formatErrorResponse } from '@/server/http/errors';

export const uuid = z.string().uuid().transform(value => value.toLowerCase());
export const date = z.string().date().refine(value => value >= '1900-01-01' && value <= '9999-12-31');
export const text = z.string().trim().min(1).max(500);
export const version = z.union([z.number().int().positive().safe(),
  z.string().regex(/^[1-9]\d{0,18}$/)]).transform(String);
export const maxMoney = BigInt('9223372036854775807');
export const money = z.string().refine(value => /^(0|[1-9]\d{0,18})$/.test(value)
  && BigInt(value) <= maxMoney);
export const positiveMoney = money.refine(value => money.safeParse(value).success && BigInt(value) > BigInt('0'));
export const headerSchema = z.object({ posting_date: date, description: text }).strict();
export const lineSchema = z.object({
  account_id: uuid,
  dimension_id: uuid.nullable().optional(),
  party_id: uuid.nullable().optional(),
  base_debit_amount: money,
  base_credit_amount: money,
  memo: z.string().trim().max(500).nullable().optional(),
}).strict().refine(line => money.safeParse(line.base_debit_amount).success
  && money.safeParse(line.base_credit_amount).success
  && (BigInt(line.base_debit_amount) > BigInt('0')) !== (BigInt(line.base_credit_amount) > BigInt('0')));
export const journalSchema = z.object({
  header: headerSchema, lines: z.array(lineSchema).min(2).max(500),
}).strict().superRefine((value, ctx) => {
  if (value.lines.some(line => !money.safeParse(line.base_debit_amount).success
    || !money.safeParse(line.base_credit_amount).success)) return;
  const debit = value.lines.reduce((sum, line) => sum + BigInt(line.base_debit_amount), BigInt('0'));
  const credit = value.lines.reduce((sum, line) => sum + BigInt(line.base_credit_amount), BigInt('0'));
  if (debit === BigInt('0') || debit !== credit || debit > maxMoney) {
    ctx.addIssue({ code: 'custom', message: 'INVALID_JOURNAL_BALANCE' });
  }
});
export const patchSchema = z.object({ row_version: version,
  header: headerSchema, lines: z.array(lineSchema).min(2).max(500) }).strict();
export const confirmSchema = z.object({ row_version: version }).strict();
export const reverseSchema = z.object({ row_version: version, posting_date: date, reason: text }).strict();
export const listSchema = z.object({ source_id: uuid.optional(), id: uuid.optional(),
  from: date.optional(), to: date.optional(), status: z.enum(['DRAFT', 'POSTED']).optional() }).strict()
  .refine(value => !value.from || !value.to || value.from <= value.to);
export type JournalInput = z.infer<typeof journalSchema>;
export type JournalLine = z.infer<typeof lineSchema>;
export type FinanceContext = Pick<RouteContext, 'client' | 'companyId' | 'branchId' | 'memberId' | 'idempotencyKey'>;
export type JournalSource = { type: 'SHIPMENT' | 'PAYROLL' | 'COSTING' | 'DEPRECIATION' |
  'ASSET_DISPOSAL' | 'IMPORT' | 'PERIOD_CLOSE' | 'BANK' | 'EXPENSE' | 'GOODS_RECEIPT' | 'SALES_RETURN'; id: string; key: string };

export function reject(code: string, status = 409): never {
  throw new HttpError(status, code, '요청한 회계 작업을 처리할 수 없습니다');
}

export function recordId(params: Record<string, string>, key = 'id') {
  const result = uuid.safeParse(params[key]);
  if (!result.success) reject('INVALID_ID', 400);
  return result.data;
}

export async function permission(ctx: FinanceContext, action: string, type: string, branch = ctx.branchId ?? null) {
  const result = await ctx.client.query<{ allowed: boolean }>(`SELECT app.can(app.current_actor_id(),$1,
    jsonb_build_object('type',$2::text,'branch_id',$3::uuid)) AS allowed`, [action, type, branch]);
  if (!result.rows[0]?.allowed) reject('FORBIDDEN', 403);
}

export function financeRoute<I, O>(definition: RouteDefinition<I, O> & { requireMfa?: boolean }) {
  const handler = defineRoute(definition);
  return async (req: Request, ctx?: { params?: Promise<Record<string, string>> }) => {
    // begin_request casts these headers to uuid; reject malformed scope before that cast.
    if (req.headers.get('authorization')?.startsWith('Bearer ')) {
      const company = req.headers.get('x-company-id');
      const branch = req.headers.get('x-branch-id');
      if (!uuid.safeParse(company).success || (branch !== null && !uuid.safeParse(branch).success)) {
        return formatErrorResponse(400, 'INVALID_SCOPE', '회사·지점 식별자를 확인하세요');
      }
    }
    const key = req.headers.get('idempotency-key');
    if (key && (key.length > 200 || !/^[\x21-\x7e]+$/.test(key))) {
      return formatErrorResponse(400, 'INVALID_IDEMPOTENCY_KEY', '요청 식별자를 확인하세요');
    }
    const query = new URL(req.url).searchParams;
    if ([...new Set(query.keys())].some(name => query.getAll(name).length > 1)) {
      return formatErrorResponse(400, 'INVALID_QUERY', '중복 조회 조건을 확인하세요');
    }
    if (key) {
      const hasBody = !['GET', 'HEAD'].includes(req.method);
      const bodyText = hasBody ? await req.text() : undefined;
      const headers = new Headers(req.headers);
      headers.set('idempotency-key',
        `finance:${req.method}:${new URL(req.url).pathname}:${req.headers.get('x-branch-id') ?? 'company'}:${key}`);
      const scoped = new Request(req.url, { method: req.method, headers, ...(hasBody ? { body: bodyText } : {}) });
      return handler(scoped, ctx);
    }
    return handler(req, ctx);
  };
}

export async function financeScope(ctx: FinanceContext) {
  if (!ctx.branchId) return { branch: null, taxUnit: null };
  const found = await ctx.client.query(`SELECT id,tax_unit_id FROM app.branch
    WHERE company_id=$1 AND id=$2 AND status='ACTIVE' FOR SHARE`,
  [ctx.companyId, ctx.branchId]);
  if (!found.rows[0]) reject('INVALID_BRANCH', 403);
  return { branch: found.rows[0].id as string, taxUnit: found.rows[0].tax_unit_id as string | null };
}

export async function financeRecord(ctx: FinanceContext, table: string, id: string, columns: string) {
  const allowed = ['bank_account', 'corporate_card', 'card_transaction', 'bank_transaction',
    'expense_claim', 'budget', 'tax_invoice', 'fixed_asset', 'depreciation_schedule', 'cash_flow_plan'];
  if (!allowed.includes(table)) reject('INVALID_RESOURCE', 400);
  const found = await ctx.client.query(`SELECT id,branch_id,tax_unit_id,row_version::text,${columns}
    FROM app.${table} WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
      AND ($3::uuid IS NULL OR branch_id=$3) FOR UPDATE`, [ctx.companyId, id, ctx.branchId ?? null]);
  if (!found.rows[0]) reject('NOT_FOUND', 404);
  return found.rows[0];
}
