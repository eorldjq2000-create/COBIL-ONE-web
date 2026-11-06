import { verifyAccessToken } from '../auth/verifyAccessToken';
import { withRequest } from '../db/withRequest';
import { withReadRequest } from '../db/withReadRequest';
import { can, PermissionGrant } from '../authz/can';
import { RouteDefinition, RouteContext } from './types';
import { HttpError, formatErrorResponse } from './errors';
import { computeRequestHash, acquireOrWaitIdempotentRecord, saveIdempotentRecord } from './idempotency';
import { handleImpersonatedRoute } from '../impersonation/routeGuard';

export function defineRoute<TInput = any, TOutput = any>(
  definition: RouteDefinition<TInput, TOutput>
) {
  return async (req: Request, context?: { params?: Promise<any> | any }): Promise<Response> => {
    try {
      if (definition.method && req.method !== definition.method) {
        return formatErrorResponse(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 HTTP 메소드입니다');
      }

      // 1. 인증 검증
      const authHeader = req.headers.get('authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 누락되었습니다');
      }
      const token = authHeader.slice(7).trim();
      let authUser;
      try {
        authUser = await verifyAccessToken(token);
      } catch {
        return formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다');
      }

      // 2. 테넌트 컨텍스트
      const companyId = req.headers.get('x-company-id');
      if (!companyId) {
        return formatErrorResponse(400, 'BAD_REQUEST', '회사 식별자(x-company-id)가 누락되었습니다');
      }
      const branchId = req.headers.get('x-branch-id') || null;

      // 3. 쓰기 작업 Idempotency-Key 필수 검증
      const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
      const idempotencyKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
      if (isWrite && !idempotencyKey) {
        return formatErrorResponse(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요합니다');
      }

      // 4. 입력 파싱 및 Zod 검증
      let rawText = '';
      let input: any = undefined;
      if (isWrite) {
        rawText = await req.text();
        if (rawText.trim()) {
          try {
            input = JSON.parse(rawText);
          } catch {
            return formatErrorResponse(400, 'INVALID_JSON', '요청 본문이 올바른 JSON 형식이 아닙니다');
          }
        } else {
          input = {};
        }
      } else {
        const url = new URL(req.url);
        input = Object.fromEntries(url.searchParams.entries());
      }

      if (definition.schema) {
        const parseResult = definition.schema.safeParse(input);
        if (!parseResult.success) {
          return formatErrorResponse(400, 'VALIDATION_ERROR', '입력값 검증에 실패했습니다');
        }
        input = parseResult.data;
      }

      const resolvedParams = context?.params ? await context.params : {};

      // 5. 대리접속 세션 분기 (헤더 존재 시)
      const impersonationSessionId = req.headers.get('x-impersonation-session');
      if (impersonationSessionId) {
        return await handleImpersonatedRoute(
          req, impersonationSessionId, authUser, companyId, input, resolvedParams, definition
        );
      }

      const requestHash = isWrite ? computeRequestHash(rawText) : '';
      const executeInDb = definition.readOnly ? withReadRequest : withRequest;

      // 6. DB 트랜잭션 실행
      const responseData = await executeInDb(
        { user_id: authUser.id, companyId, branchId },
        async (client) => {
          const memberRes = await client.query(
            `SELECT m.id AS member_id
             FROM app.member m
             JOIN app.membership ms ON ms.member_id = m.id AND ms.company_id = $1
             WHERE m.company_id = $1
               AND (m.id = $2 OR m.auth_user_id = $2)
               AND m.status = 'ACTIVE' AND ms.status = 'ACTIVE'
               AND ms.valid_from <= CURRENT_DATE
               AND (ms.valid_to IS NULL OR ms.valid_to >= CURRENT_DATE)
             LIMIT 1`,
            [companyId, authUser.id]
          );

          if (memberRes.rows.length === 0) {
            throw new HttpError(403, 'FORBIDDEN', '활성 멤버십이 존재하지 않습니다');
          }
          const memberId = memberRes.rows[0].member_id;

          if (definition.action && definition.resourceType) {
            const grantsRes = await client.query(
              `SELECT * FROM app.permission_grant
               WHERE company_id = $1 AND member_id = $2
                 AND cancelled_at IS NULL
                 AND valid_from <= clock_timestamp()
                 AND (valid_to IS NULL OR valid_to > clock_timestamp())`,
              [companyId, memberId]
            );
            const grants = grantsRes.rows as PermissionGrant[];
            const allowed = can(
              { id: memberId, companyId, branchId },
              definition.action,
              { type: definition.resourceType, companyId, branchId },
              grants
            );
            if (!allowed) {
              throw new HttpError(403, 'FORBIDDEN', '요청 작업을 수행할 권한이 없습니다');
            }
          }

          if (isWrite && idempotencyKey) {
            const acq = await acquireOrWaitIdempotentRecord(
              client, companyId, idempotencyKey, requestHash
            );
            if (acq.action === 'CACHED') {
              if (
                definition.idempotencyStoreBody === false ||
                (acq.body && typeof acq.body === 'object' && (acq.body as any).stored === false)
              ) {
                throw new HttpError(409, 'ALREADY_PROCESSED', '이미 처리된 요청입니다');
              }
              return { isCached: true, status: acq.status, body: acq.body };
            }
          }

          const routeCtx: RouteContext<TInput> = {
            req, client, authUser, companyId, branchId,
            user_id: authUser.id, memberId, input,
            params: resolvedParams, idempotencyKey,
          };

          const result = await definition.handler(routeCtx);
          const successStatus =
            definition.successStatus || (req.method === 'POST' ? 201 : 200);

          if (isWrite && idempotencyKey) {
            const bodyToStore =
              definition.idempotencyStoreBody === false ? { stored: false } : result;
            await saveIdempotentRecord(client, companyId, idempotencyKey, {
              requestHash,
              responseStatus: successStatus,
              responseBody: bodyToStore,
            });
          }

          return { isCached: false, status: successStatus, body: result };
        }
      );

      return Response.json(responseData.body, { status: responseData.status });
    } catch (err: any) {
      if (err instanceof HttpError) {
        return formatErrorResponse(err.status, err.code, err.message);
      }
      if (err.code === '23505' || err.code === '23514' || /negative|가용량|재고/i.test(err.message)) {
        return formatErrorResponse(409, 'CONFLICT', '재고 부족 또는 비즈니스 제약조건 위반입니다');
      }
      console.error('[defineRoute] unhandled', { code: err?.code });
      return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
    }
  };
}
