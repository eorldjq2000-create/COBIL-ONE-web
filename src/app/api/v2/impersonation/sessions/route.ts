import crypto from 'node:crypto';
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { requireAal2 } from '@/server/auth/requireAal2';
import { resolveIdentity } from '@/server/auth/resolveIdentity';
import { getPool } from '@/server/db/pool';
import { HttpError, formatErrorResponse } from '@/server/http/errors';
import { IMPERSONATION_READABLE } from '@/server/impersonation/allowlist';

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  MFA_REQUIRED: '추가 인증이 필요합니다',
};

const sessionSchema = z.object({
  company_id: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/),
  allowed_resources: z
    .array(z.string())
    .min(1)
    .max(20)
    .refine((items) =>
      items.every((it) => (IMPERSONATION_READABLE as readonly string[]).includes(it))
    ),
  minutes: z.number().int().min(5).max(60),
});

export async function POST(req: Request): Promise<Response> {
  // 1. 인증 헤더 및 토큰 검증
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

  // 2. AAL2 검증
  try {
    requireAal2(authUser);
  } catch (err: any) {
    if (err instanceof HttpError) {
      if (Object.hasOwn(ERROR_MESSAGES, err.code)) {
        return formatErrorResponse(err.status, err.code, ERROR_MESSAGES[err.code]);
      }
      return formatErrorResponse(500, 'INTERNAL', '처리 중 오류가 발생했습니다');
    }
    return formatErrorResponse(403, 'MFA_REQUIRED', '추가 인증이 필요합니다');
  }

  // 3. 입력값 검증
  let rawBody;
  try {
    rawBody = await req.json();
  } catch {
    return formatErrorResponse(400, 'INVALID_JSON', '올바른 JSON 형식이 아닙니다');
  }

  const parsed = sessionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return formatErrorResponse(400, 'VALIDATION_ERROR', '입력값 검증에 실패했습니다');
  }
  const body = parsed.data;

  // 4. DB 연결 및 운영자 활성 상태 확인 후 start_impersonation 호출
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const identity = await resolveIdentity(client, authUser.id);
    if (identity.operator?.status !== 'ACTIVE') {
      await client.query('ROLLBACK');
      return formatErrorResponse(403, 'NOT_OPERATOR', '플랫폼 운영자 권한이 필요합니다');
    }
    const operatorId = identity.operator.id;

    const codeHash = crypto
      .createHash('sha256')
      .update(`${body.company_id}:${body.code}`)
      .digest();

    const startRes = await client.query<{ res: any }>(
      'SELECT app.start_impersonation($1, $2, $3, $4, $5) as res',
      [operatorId, body.company_id, codeHash, body.allowed_resources, body.minutes]
    );

    // 시도 실패 행도 남기기 위해 트랜잭션은 COMMIT
    await client.query('COMMIT');

    const result = startRes.rows[0].res;
    if (!result.ok) {
      if (result.error === 'TOO_MANY_ATTEMPTS') {
        return formatErrorResponse(429, 'TOO_MANY_ATTEMPTS', '로그인 시도 횟수를 초과했습니다');
      }
      return formatErrorResponse(400, 'APPROVAL_INVALID', '유효하지 않은 승인 코드입니다');
    }

    return Response.json(
      {
        session_id: result.session_id,
        expires_at: result.expires_at,
        banner_text: result.banner_text,
      },
      { status: 201 }
    );
  } catch (err: any) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
  } finally {
    client.release();
  }
}

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'impersonation_approval',
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const r = await client.query(
      `SELECT id, status, starts_at, expires_at, banner_text, allowed_resources
         FROM app.impersonation_session
        WHERE company_id = $1 AND status IN ('PENDING_MFA','ACTIVE')
          AND ended_at IS NULL AND expires_at > now()
        ORDER BY starts_at DESC NULLS LAST
        LIMIT 20`,
      [companyId]
    );
    return { rows: r.rows };
  },
});

