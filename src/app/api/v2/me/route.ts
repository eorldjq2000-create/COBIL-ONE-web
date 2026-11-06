import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { resolveIdentity } from '@/server/auth/resolveIdentity';
import { getPool } from '@/server/db/pool';
import { formatErrorResponse } from '@/server/http/errors';

export async function GET(req: Request): Promise<Response> {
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

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const identity = await resolveIdentity(client, authUser.id);
    await client.query('COMMIT');

    const isPlatformOperator = identity.operator?.status === 'ACTIVE';
    const operatorMfaOk =
      isPlatformOperator && authUser.payload?.aal === 'aal2';

    return Response.json({
      authUserId: authUser.id,
      isPlatformOperator,
      operatorMfaOk,
      memberships: identity.memberships,
    });
  } catch (err: any) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
  } finally {
    client.release();
  }
}
