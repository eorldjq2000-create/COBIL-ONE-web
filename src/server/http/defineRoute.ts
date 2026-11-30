import type { PoolClient } from 'pg';
import { getPool } from '../db/pool';
import type { RequestContext } from '../db/types';
import { verifyAccessToken } from '../auth/verifyAccessToken';
import { withRequest } from '../db/withRequest';
import { withReadRequest } from '../db/withReadRequest';
import { can, PermissionGrant } from '../authz/can';
import { RouteDefinition, RouteContext } from './types';
import { requireAal2 } from '../auth/requireAal2';
import type { AuthUser } from '../auth/types';
import { HttpError, formatErrorResponse } from './errors';
import { computeRequestHash, acquireOrWaitIdempotentRecord, saveIdempotentRecord } from './idempotency';
import { handleImpersonatedRoute } from '../impersonation/routeGuard';
import { withImpersonation } from '../db/withImpersonation';
import { assertRouteModules } from '../modules/assertRouteModules';
import { summarizeGrants } from '@/lib/v2/profilePermissions';
import type { ProfilePermission } from '@/lib/v2/profile';
import { assertLocalLicenseWritable } from '../local/licenseWriteGuard';

export type RouteDefinitionWithMfa<TInput = any, TOutput = any> = RouteDefinition<TInput, TOutput> & {
  requireMfa?: boolean; module?: string;
};

const MFA_SENSITIVE_KEYS = [
  'canViewHR', 'canWriteHR', 'canViewAllPayroll', 'canViewEvaluations',
  'canViewFinance', 'canWriteFinance', 'canManageSettings', 'canManagePermissions', 'canManageEmployeeId',
] as const;

async function enforceProfileMfa(
  client: PoolClient, companyId: string, memberId: string, authUser: AuthUser, grants: PermissionGrant[],
): Promise<void> {
  if (authUser?.payload?.aal === 'aal2') return;
  const profileGrants: ProfilePermission[] = grants.map((g) => ({
    action: g.action, resource: g.resource_type, scope: g.scope_type, scopeId: g.scope_id ?? null,
  }));
  const isMaster = profileGrants.some((g) => g.scope === 'COMPANY' && g.action === '*' && g.resource === '*');
  const perms = summarizeGrants(profileGrants);
  const hasSensitive = MFA_SENSITIVE_KEYS.some((k) => perms[k] === true);
  let highRank = false;
  if (!isMaster && !hasSensitive) {
    const gradeRes = await client.query<{ rank_no: number }>(
      `SELECT g.rank_no FROM app.role_grade g JOIN app.permission_grant p ON p.role_grade_id = g.id AND p.company_id = g.company_id
       WHERE p.company_id = $1 AND p.member_id = $2 AND p.cancelled_at IS NULL AND g.cancelled_at IS NULL
         AND p.valid_from <= clock_timestamp() AND (p.valid_to IS NULL OR p.valid_to > clock_timestamp())
       ORDER BY g.rank_no DESC, g.id LIMIT 1`, [companyId, memberId]);
    highRank = (gradeRes.rows[0]?.rank_no ?? 0) >= 80;
  }
  if (!isMaster && !hasSensitive && !highRank) return;
  const settingRes = await client.query<{ setting_key: string; value: unknown }>(
    `SELECT DISTINCT ON (setting_key) setting_key, value FROM app.company_setting
     WHERE company_id = $1 AND setting_key IN ('mfa_enforced', 'local_mode_mfa_enabled')
       AND cancelled_at IS NULL AND effective_from <= clock_timestamp() AND (effective_to IS NULL OR effective_to > clock_timestamp())
     ORDER BY setting_key, effective_from DESC, id DESC`, [companyId]);
  const byKey = new Map(settingRes.rows.map((r) => [r.setting_key, r.value]));
  const mfaEnforced = byKey.get('mfa_enforced');
  if (mfaEnforced === true) { requireAal2(authUser); return; }
  const localVal = byKey.get('local_mode_mfa_enabled');
  const localDisabled = localVal === false || (typeof localVal === 'object' && localVal !== null && (localVal as Record<string, unknown>).enabled === false);
  if (mfaEnforced === false || localDisabled) return;
  if (process.env.COBIL_LOCAL_MODE === 'true') requireAal2(authUser);
}

export function defineRoute<TInput = any, TOutput = any>(definition: RouteDefinitionWithMfa<TInput, TOutput>) {
  return async (req: Request, context?: { params?: Promise<any> | any }): Promise<Response> => {
    try {
      if (definition.method && req.method !== definition.method) return formatErrorResponse(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 HTTP 메소드입니다');
      const authHeader = req.headers.get('authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) return formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 누락되었습니다');
      let authUser: AuthUser;
      try { authUser = await verifyAccessToken(authHeader.slice(7).trim()); }
      catch { return formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다'); }
      if (definition.requireMfa) requireAal2(authUser);
      const companyId = req.headers.get('x-company-id');
      if (!companyId) return formatErrorResponse(400, 'BAD_REQUEST', '회사 식별자(x-company-id)가 누락되었습니다');
      const branchId = req.headers.get('x-branch-id') || null;
      const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
      if (isWrite) await assertLocalLicenseWritable(req, authUser.id);
      const idempotencyKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
      if (isWrite && !idempotencyKey) return formatErrorResponse(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요합니다');
      let rawText = '';
      let input: any = undefined;
      if (isWrite) {
        rawText = await req.text();
        if (rawText.trim()) {
          try { input = JSON.parse(rawText); } catch { return formatErrorResponse(400, 'INVALID_JSON', '요청 본문이 올바른 JSON 형식이 아닙니다'); }
        } else { input = {}; }
      } else { input = Object.fromEntries(new URL(req.url).searchParams.entries()); }
      if (definition.schema) {
        const parseResult = definition.schema.safeParse(input);
        if (!parseResult.success) return formatErrorResponse(400, 'VALIDATION_ERROR', '입력값 검증에 실패했습니다');
        input = parseResult.data;
      }
      const resolvedParams = context?.params ? await context.params : {};
      const impersonationSessionId = req.headers.get('x-impersonation-session');
      if (impersonationSessionId) {
        try { await withImpersonation(impersonationSessionId, c => assertRouteModules(c, companyId, { declared: definition.module, req, input })); }
        catch (err) { if (err instanceof HttpError) throw err; }
        return await handleImpersonatedRoute(req, impersonationSessionId, authUser, companyId, input, resolvedParams, definition);
      }
      const requestHash = isWrite ? computeRequestHash(rawText) : '';
      const dbContext = { user_id: authUser.id, companyId, branchId };
      const authorize = async (client: PoolClient): Promise<string> => {
        const memberRes = await client.query(
          `SELECT m.id AS member_id FROM app.member m JOIN app.membership ms ON ms.member_id = m.id AND ms.company_id = $1
           WHERE m.company_id = $1 AND (m.id = $2 OR m.auth_user_id = $2) AND m.status = 'ACTIVE' AND ms.status = 'ACTIVE'
             AND ms.valid_from <= CURRENT_DATE AND (ms.valid_to IS NULL OR ms.valid_to >= CURRENT_DATE) LIMIT 1`, [companyId, authUser.id]);
        if (memberRes.rows.length === 0) throw new HttpError(403, 'FORBIDDEN', '활성 멤버십이 존재하지 않습니다');
        const memberId = memberRes.rows[0].member_id;
        await assertRouteModules(client, companyId, { declared: definition.module, req, input });
        const grantsRes = await client.query<PermissionGrant>(
          `SELECT * FROM app.permission_grant WHERE company_id = $1 AND member_id = $2
             AND cancelled_at IS NULL AND valid_from <= clock_timestamp() AND (valid_to IS NULL OR valid_to > clock_timestamp())`, [companyId, memberId]);
        if (definition.action && definition.resourceType &&
          !can({ id: memberId, companyId, branchId }, definition.action, { type: definition.resourceType, companyId, branchId }, grantsRes.rows)) {
          throw new HttpError(403, 'FORBIDDEN', '요청 작업을 수행할 권한이 없습니다');
        }
        if (!definition.requireMfa) await enforceProfileMfa(client, companyId, memberId, authUser, grantsRes.rows);
        return memberId;
      };
      const cachedResponse = (status: number, body: unknown) => {
        if (definition.idempotencyStoreBody === false || (body && typeof body === 'object' && (body as any).stored === false)) {
          throw new HttpError(409, 'ALREADY_PROCESSED', '이미 처리된 요청입니다');
        }
        return { status, body };
      };
      const run = async (executeInDb: typeof withRequest): Promise<Response> => {
        let pre: unknown;
        if (definition.beforeTx) {
          const probe = await executeInDb(dbContext, async (client) => {
            const memberId = await authorize(client);
            if (isWrite && idempotencyKey) {
              const existing = await client.query(`SELECT status, payload FROM app.outbox_event WHERE company_id = $1 AND topic = 'idempotency' AND dedupe_key = $2`, [companyId, idempotencyKey]);
              const row = existing.rows[0];
              if (row) {
                if (row.payload.requestHash !== requestHash) throw new HttpError(409, 'CONFLICT', '동일한 Idempotency-Key에 다른 본문이 전송되었습니다');
                if (row.status !== 'DELIVERED') throw new HttpError(409, 'CONFLICT', '동일한 Idempotency-Key 작업이 아직 진행 중입니다');
                return { memberId, cached: cachedResponse(row.payload.responseStatus ?? 200, row.payload.responseBody) };
              }
            }
            return { memberId, cached: undefined };
          });
          if (probe.cached) return Response.json(probe.cached.body, { status: probe.cached.status });
          pre = await definition.beforeTx({ req, authUser, companyId, branchId, memberId: probe.memberId, input, params: resolvedParams, idempotencyKey });
        }
        const responseData = await executeInDb(dbContext, async (client) => {
          const memberId = await authorize(client);
          if (isWrite && idempotencyKey) {
            const acq = await acquireOrWaitIdempotentRecord(client, companyId, idempotencyKey, requestHash);
            if (acq.action === 'CACHED') return cachedResponse(acq.status, acq.body);
          }
          const routeCtx: RouteContext<TInput> = { req, client, authUser, companyId, branchId, user_id: authUser.id, memberId, input, params: resolvedParams, idempotencyKey, ...(definition.beforeTx ? { pre } : {}) };
          const result = await definition.handler(routeCtx);
          const successStatus = definition.successStatus || (req.method === 'POST' ? 201 : 200);
          if (isWrite && idempotencyKey) {
            await saveIdempotentRecord(client, companyId, idempotencyKey, {
              requestHash, responseStatus: successStatus, responseBody: definition.idempotencyStoreBody === false ? { stored: false } : result,
            });
          }
          return { status: successStatus, body: result };
        });
        return Response.json(responseData.body, { status: responseData.status });
      };
      if (definition.beforeTx) return await withHookSession(dbContext, isWrite ? idempotencyKey : null, run);
      return await run(definition.readOnly ? withReadRequest : withRequest);
    } catch (err: any) {
      const e = err?.code === '42501' ? new HttpError(403, 'FORBIDDEN', '해당 리소스 또는 지점에 대한 접근 권한이 없습니다') : err;
      if (e instanceof HttpError) return formatErrorResponse(e.status, e.code, e.message);
      if (e?.code === '23505' || e?.code === '23514' || /negative|가용량|재고/i.test(e?.message ?? '')) {
        const stock = /negative|가용량|재고/i.test(e?.message ?? '');
        return formatErrorResponse(409, 'CONFLICT', stock ? '재고 부족 또는 비즈니스 제약조건 위반입니다' : '이미 처리되었거나 저장 규칙에 맞지 않는 요청입니다');
      }
      console.error('[defineRoute] unhandled', { code: e?.code });
      return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
    }
  };
}

async function withHookSession(ctx: RequestContext, key: string | null, run: (execute: typeof withRequest) => Promise<Response>) {
  const client = await getPool().connect();
  try {
    if (key) await client.query("SELECT pg_advisory_lock(hashtextextended($1::uuid::text || ':' || $2, 0))", [ctx.companyId, key]);
    return await run(async (_ctx, fn) => {
      try {
        await client.query('BEGIN');
        await client.query('SELECT app.begin_request($1::uuid, $2::uuid, $3::uuid)', [ctx.user_id, ctx.companyId, ctx.branchId || null]);
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    });
  } finally { client.release(true); }
}
