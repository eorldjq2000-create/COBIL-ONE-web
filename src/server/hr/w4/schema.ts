import { z } from 'zod';
import type { PoolClient } from 'pg';
import type { RouteContext } from '@/server/http/types';
import { HttpError, formatErrorResponse } from '@/server/http/errors';
import { DAY, dayStart, timeMinutes, validDate } from '@/server/engines/attendance/calcTime';

export const uuid = z.string().uuid().transform(value => value.toLowerCase());
export const date = z.string().refine(validDate);
export const rowVersion = z.union([
  z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).transform(String),
  z.string().regex(/^[1-9]\d{0,18}$/).refine(value => BigInt(value) <= BigInt('9223372036854775807')),
]);
export const text = (max: number) => z.string().trim().min(1).max(max);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const patternInput = z.object({
  code: text(50), name: text(200), start_time: time, end_time: time,
  break_minutes: z.number().int().min(0).max(1439),
  color: text(50).nullable().optional(),
}).strict().refine(validPattern);

export function validPattern(value: { start_time: string; end_time: string; break_minutes: number }): boolean {
  try {
    const start = timeMinutes(value.start_time);
    const end = timeMinutes(value.end_time);
    const gross = (end - start + 1440) % 1440;
    return Number.isSafeInteger(gross) && gross > 0 &&
      Number.isSafeInteger(value.break_minutes) && value.break_minutes >= 0 && value.break_minutes < gross;
  } catch { return false; }
}

export const assignmentInput = z.object({
  employee_id: uuid, shift_pattern_id: uuid, work_date: date,
  is_holiday: z.boolean(), notes: text(2000).nullable().optional(),
}).strict();
const versioned = { id: uuid, row_version: rowVersion };
export const shiftsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create-pattern'), pattern: patternInput }).strict(),
  z.object({ action: z.literal('update-pattern'), ...versioned, pattern: patternInput }).strict(),
  z.object({ action: z.literal('cancel-pattern'), ...versioned, reason: text(500) }).strict(),
  z.object({ action: z.literal('assign'), assignments: z.array(assignmentInput).min(1).max(366) }).strict(),
  z.object({ action: z.literal('cancel-assignment'), ...versioned, reason: text(500) }).strict(),
]);
export type ShiftAction = z.infer<typeof shiftsSchema>;

export const capacityQuery = z.object({
  starts_on: date, ends_on: date, shift_pattern_id: uuid.optional(),
}).strict().refine(value => validDate(value.starts_on) && validDate(value.ends_on) &&
  dayStart(value.ends_on) >= dayStart(value.starts_on) &&
  dayStart(value.ends_on) - dayStart(value.starts_on) < 366 * DAY);

export async function lockAttendance(client: PoolClient, companyId: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('attendance:' || $1::uuid::text, 0))", [companyId]);
}

export async function requirePermission(client: PoolClient, action: string, type: string, branchId: string | null) {
  const result = await client.query<{ allowed: boolean }>(
    `SELECT app.can(app.current_actor_id(),$1,jsonb_build_object('type',$2::text,'branch_id',$3::uuid)) AS allowed`,
    [action, type, branchId]);
  if (result.rows[0]?.allowed !== true) throw new HttpError(403, 'FORBIDDEN', 'Forbidden');
}

export async function requireScope(client: PoolClient, companyId: string, branchId: string | null) {
  const result = await client.query<{ company_id: string; wide: boolean; branches: string[] }>(
    `SELECT app.current_company_id() AS company_id,app.current_company_wide() AS wide,
      app.current_allowed_branch_ids() AS branches`);
  const scope = result.rows[0];
  if (!scope || scope.company_id !== companyId.toLowerCase() ||
    branchId !== null && !scope.wide && !scope.branches?.includes(branchId.toLowerCase())) {
    throw new HttpError(403, 'FORBIDDEN', 'Forbidden');
  }
}

export function assertContext(ctx: Pick<RouteContext, 'companyId' | 'branchId' | 'req'>) {
  if (!uuid.safeParse(ctx.companyId).success || (ctx.branchId != null && !uuid.safeParse(ctx.branchId).success)) {
    throw new HttpError(400, 'INVALID_SCOPE', 'Invalid request scope');
  }
  if (ctx.req.headers.has('x-impersonation-session')) throw new HttpError(403, 'SENSITIVE_RESOURCE', 'Forbidden');
}

export function dependencyUnavailable(dependency: string): never {
  throw new HttpError(503, `W4_${dependency}_UNAVAILABLE`, 'Required shared interface is unavailable');
}

// The shared wrapper collapses duplicate query parameters and accepts raw scope headers.
// Validate their shape before they reach PostgreSQL; authentication remains in defineRoute.
export function hrRoute<T>(handler: (req: Request, context?: { params?: Promise<T> | T }) => Promise<Response>) {
  return async (req: Request, context?: { params?: Promise<T> | T }) => {
    const company = req.headers.get('x-company-id');
    const branch = req.headers.get('x-branch-id');
    if (company !== null && !uuid.safeParse(company).success || branch !== null && !uuid.safeParse(branch).success) {
      return formatErrorResponse(400, 'INVALID_SCOPE', 'Invalid request scope');
    }
    if (req.headers.has('x-impersonation-session')) return formatErrorResponse(403, 'SENSITIVE_RESOURCE', 'Forbidden');
    const query = new URL(req.url).searchParams;
    if (new Set(query.keys()).size !== [...query.keys()].length) {
      return formatErrorResponse(400, 'DUPLICATE_QUERY', 'Duplicate query parameters');
    }
    if (company) req.headers.set('x-company-id', company.toLowerCase());
    if (branch) req.headers.set('x-branch-id', branch.toLowerCase());
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.body) {
      const reader = req.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 1024 * 1024) {
            await reader.cancel();
            return formatErrorResponse(413, 'BODY_TOO_LARGE', 'Request body is too large');
          }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      const body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
      req = new Request(req.url, { method: req.method, headers: req.headers, body, signal: req.signal });
    }
    const response = await handler(req, context);
    response.headers.set('cache-control', 'private, no-store');
    response.headers.set('x-content-type-options', 'nosniff');
    return response;
  };
}
