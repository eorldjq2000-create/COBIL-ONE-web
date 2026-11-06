import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { resolveIdentity } from '@/server/auth/resolveIdentity';
import { getPool } from '@/server/db/pool';
import { formatErrorResponse } from '@/server/http/errors';

export async function POST(
  req: Request,
  context?: { params?: Promise<{ id: string }> | { id: string } }
): Promise<Response> {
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

  const resolvedParams = context?.params ? await context.params : { id: '' };
  const sessionId = resolvedParams.id;
  if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return formatErrorResponse(400, 'BAD_REQUEST', '올바른 세션 ID가 필요합니다');
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    const identity = await resolveIdentity(client, authUser.id);
    const isOperator = identity.operator?.status === 'ACTIVE';

    const operatorId = isOperator ? identity.operator!.id : null;
    const memberAuthUserId = isOperator ? null : authUser.id;

    await client.query('BEGIN');
    const endRes = await client.query<{ res: any }>(
      'SELECT app.end_impersonation($1, $2, $3) as res',
      [sessionId, operatorId, memberAuthUserId]
    );
    await client.query('COMMIT');

    const result = endRes.rows[0]?.res;
    if (!result?.ok) {
      if (result?.error === 'SESSION_NOT_FOUND') {
        return formatErrorResponse(404, 'SESSION_NOT_FOUND', '세션을 찾을 수 없습니다');
      }
      if (result?.error === 'ALREADY_ENDED') {
        return formatErrorResponse(409, 'ALREADY_ENDED', '이미 종료된 세션입니다');
      }
      return formatErrorResponse(403, 'FORBIDDEN', '세션을 종료할 권한이 없습니다');
    }

    return Response.json({ ok: true }, { status: 200 });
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
