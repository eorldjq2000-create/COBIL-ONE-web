import crypto from 'node:crypto';
import { RouteDefinition, RouteContext } from '../http/types';
import { HttpError } from '../http/errors';
import { AuthUser } from '../auth/types';
import { withImpersonation } from '../db/withImpersonation';
import { resolveIdentity } from '../auth/resolveIdentity';
import { getPool } from '../db/pool';
import { IMPERSONATION_BLOCKED, ImpersonationBlocked } from './allowlist';

export async function handleImpersonatedRoute<TInput, TOutput>(
  req: Request,
  sessionId: string,
  authUser: AuthUser,
  companyId: string,
  input: TInput,
  resolvedParams: Record<string, string>,
  definition: RouteDefinition<TInput, TOutput>
): Promise<Response> {
  const method = req.method;
  const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  if (isWrite) {
    throw new HttpError(403, 'IMPERSONATION_READ_ONLY', '대리접속 모드에서는 쓰기 작업이 금지됩니다');
  }

  const rType = definition.resourceType || '';
  if (!rType || IMPERSONATION_BLOCKED.includes(rType as ImpersonationBlocked)) {
    throw new HttpError(403, 'IMPERSONATION_FORBIDDEN_RESOURCE', '접근이 차단된 자원입니다');
  }

  if (authUser?.payload?.aal !== 'aal2') {
    throw new HttpError(403, 'MFA_REQUIRED', '추가 인증이 필요합니다');
  }

  const pool = getPool();
  const probeClient = await pool.connect();
  let bannerText: string;
  let targetMemberId: string;

  try {
    const identity = await resolveIdentity(probeClient, authUser.id);
    if (identity.operator?.status !== 'ACTIVE') {
      throw new HttpError(403, 'NOT_OPERATOR', '활성 플랫폼 운영자만 접근 가능합니다');
    }
    const operatorId = identity.operator.id;

    // ④ 사전 별도 트랜잭션으로 record_impersonation_read 커밋 (fail-closed)
    const requestId = crypto.randomUUID();
    const resourceId = resolvedParams?.id && /^[0-9a-f-]{36}$/i.test(resolvedParams.id)
      ? resolvedParams.id
      : null;

    await probeClient.query('BEGIN');
    try {
      const recRes = await probeClient.query<{ res: any }>(
        'SELECT app.record_impersonation_read($1, $2, $3, $4, $5) as res',
        [sessionId, operatorId, rType, resourceId, requestId]
      );
      await probeClient.query('COMMIT');

      const info = recRes.rows[0]?.res;
      if (companyId !== info?.company_id) {
        throw new HttpError(403, 'COMPANY_MISMATCH', '세션의 대상 회사와 일치하지 않습니다');
      }
      bannerText = String(info.banner_text || '본사 운영자가 읽기 전용으로 접속 중입니다');
    } catch (recordErr: any) {
      try {
        await probeClient.query('ROLLBACK');
      } catch {
        // ignore
      }
      if (recordErr instanceof HttpError) throw recordErr;
      throw new HttpError(403, 'IMPERSONATION_ACCESS_DENIED', '대리접속 권한이 없거나 자원이 차단되었습니다');
    }
  } finally {
    probeClient.release();
  }

  // ⑤ withImpersonation 핸들러 실행
  const result = await withImpersonation(sessionId, async (dbClient) => {
    // 세션의 target_member_id를 DB 세팅에서 가져옴
    const actorRes = await dbClient.query('SELECT app.current_actor_id() as actor_id');
    targetMemberId = actorRes.rows[0]?.actor_id || '';

    const routeCtx: RouteContext<TInput> = {
      req,
      client: dbClient,
      authUser,
      companyId,
      branchId: null,
      user_id: authUser.id,
      memberId: targetMemberId,
      input,
      params: resolvedParams,
      idempotencyKey: null,
    };
    return definition.handler(routeCtx);
  });

  const responseHeaders = new Headers({
    'content-type': 'application/json',
    'x-impersonation-banner': encodeURIComponent(bannerText),
  });

  const successStatus = definition.successStatus || (req.method === 'POST' ? 201 : 200);
  return new Response(JSON.stringify(result), {
    status: successStatus,
    headers: responseHeaders,
  });
}
