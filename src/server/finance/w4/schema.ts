import { z } from 'zod';
import type { RouteContext, RouteDefinition } from '@/server/http/types';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError, formatErrorResponse } from '@/server/http/errors';

export const uuid = z.string().uuid().transform(value => value.toLowerCase());
export const date = z.string().date().refine(value => value >= '1900-01-01' && value <= '9999-12-31');
export const text = z.string().trim().min(1).max(500);
export const version = z.union([z.number().int().positive().safe(),
  z.string().regex(/^[1-9]\d{0,18}$/)]).transform(String);
export const maxMoney = 9223372036854775807n;
export const money = z.string().regex(/^(0|[1-9]\d{0,18})$/)
  .refine(value => BigInt(value) <= maxMoney);
export const positiveMoney = money.refine(value => BigInt(value) > 0n);
export const headerSchema = z.object({ posting_date: date, description: text }).strict();
export const lineSchema = z.object({
  account_id: uuid,
  dimension_id: uuid.nullable().optional(),
  party_id: uuid.nullable().optional(),
  base_debit_amount: money,
  base_credit_amount: money,
  memo: z.string().trim().max(500).nullable().optional(),
}).strict().refine(line => (BigInt(line.base_debit_amount) > 0n) !==
  (BigInt(line.base_credit_amount) > 0n));
export const journalSchema = z.object({
  header: headerSchema, lines: z.array(lineSchema).min(2).max(500),
}).strict().superRefine((value, ctx) => {
  const debit = value.lines.reduce((sum, line) => sum + BigInt(line.base_debit_amount), 0n);
  const credit = value.lines.reduce((sum, line) => sum + BigInt(line.base_credit_amount), 0n);
  if (debit === 0n || debit !== credit || debit > maxMoney) {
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
  'ASSET_DISPOSAL' | 'IMPORT' | 'PERIOD_CLOSE' | 'BANK' | 'EXPENSE'; id: string; key: string };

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
    if (key) {
      const scoped = new Request(req);
      scoped.headers.set('idempotency-key',
        `finance:${req.method}:${new URL(req.url).pathname}:${req.headers.get('x-branch-id') ?? 'company'}:${key}`);
      return handler(scoped, ctx);
    }
    return handler(req, ctx);
  };
}
