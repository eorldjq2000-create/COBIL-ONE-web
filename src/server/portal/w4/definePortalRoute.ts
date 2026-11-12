import type { PoolClient } from 'pg';
import { getPool } from '@/server/db/pool';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { computeRequestHash, acquireOrWaitIdempotentRecord, saveIdempotentRecord } from '@/server/http/idempotency';
import { resolvePortalPrincipal } from './auth';
import type { PortalRouteDefinition } from './types';
import { assertModuleEnabled } from '@/server/modules/checkModule';

export function definePortalRoute<TInput = any, TOutput = any>(
  definition: PortalRouteDefinition<TInput, TOutput>
) {
  return async (req: Request, context?: { params?: Promise<any> | any }): Promise<Response> => {
    let client: PoolClient | null = null;
    try {
      if (definition.method && req.method !== definition.method) {
        return formatErrorResponse(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 HTTP 메소드입니다');
      }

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

      const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
      const idempotencyKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
      if (isWrite && !idempotencyKey) {
        return formatErrorResponse(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요합니다');
      }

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
        input = Object.fromEntries(new URL(req.url).searchParams.entries());
      }

      if (definition.schema) {
        const parseResult = definition.schema.safeParse(input);
        if (!parseResult.success) {
          return formatErrorResponse(400, 'VALIDATION_ERROR', '입력값 검증에 실패했습니다');
        }
        input = parseResult.data;
      }

      const resolvedParams = context?.params ? await context.params : {};
      const pool = getPool();
      client = await pool.connect();

      await client.query('BEGIN');

      const session = await resolvePortalPrincipal(client, authUser.id, req);

      await client.query(`SELECT set_config('app.portal_principal_id', $1, true)`, [session.principalId]);
      await client.query(`SELECT set_config('app.current_company_id', $1, true)`, [session.companyId]);
      await client.query(`SELECT set_config('app.portal_party_id', $1, true)`, [session.partyId]);
      await assertModuleEnabled(client, session.companyId, 'U', req.method);

      const requestHash = isWrite ? computeRequestHash(rawText) : '';
      if (isWrite && idempotencyKey) {
        const idempRec = await acquireOrWaitIdempotentRecord(client, session.companyId, idempotencyKey, requestHash);
        if (idempRec.action === 'CACHED') {
          await client.query('COMMIT');
          return new Response(JSON.stringify(idempRec.body), {
            status: idempRec.status,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        }
      }

      const output = await definition.handler({
        req,
        session,
        client,
        params: resolvedParams,
        input,
      });

      const statusCode = req.method === 'POST' ? 201 : 200;
      if (isWrite && idempotencyKey) {
        await saveIdempotentRecord(client, session.companyId, idempotencyKey, {
          requestHash,
          responseStatus: statusCode,
          responseBody: output,
        });
      }

      await client.query('COMMIT');

      if (output instanceof Response) {
        return output;
      }

      return new Response(JSON.stringify(output), {
        status: statusCode,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    } catch (error: any) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback failure
        }
      }
      if (error instanceof HttpError) {
        return formatErrorResponse(error.status, error.code, error.message);
      }
      return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '포털 요청 처리 중 오류가 발생했습니다');
    } finally {
      if (client) client.release();
    }
  };
}
