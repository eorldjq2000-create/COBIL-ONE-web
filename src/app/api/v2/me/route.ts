import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { z } from 'zod';
import { readMeProfile } from '@/server/auth/meProfile';
import { getPool } from '@/server/db/pool';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { attachBrowserSession } from '@/server/auth/browserSessionCookie';

const privateHeaders = { 'Cache-Control': 'private, no-store', Vary: 'Authorization, x-company-id', 'X-Robots-Tag': 'noindex' };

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

  const selectedCompany = req.headers.get('x-company-id');
  if (selectedCompany !== null && !z.uuid().safeParse(selectedCompany).success) {
    return formatErrorResponse(400, 'BAD_REQUEST', '회사 식별자가 올바르지 않습니다');
  }
  let client;
  try {
    client = await getPool().connect();
    // begin_request는 요청 컨텍스트 행을 쓰므로 READ ONLY로 시작하지 않는다.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await client.query("SET LOCAL timezone = 'Asia/Seoul'");
    await client.query("SET LOCAL statement_timeout = '10s'");
    const profile = await readMeProfile(client, authUser, selectedCompany);
    await client.query('COMMIT');
    return attachBrowserSession(Response.json(profile, { headers: privateHeaders }), req, token, authUser);
  } catch (error) {
    try {
      await client?.query('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    if (error instanceof HttpError) return formatErrorResponse(error.status, error.code, error.message);
    if ((error as { code?: string }).code === '42501') return formatErrorResponse(403, 'FORBIDDEN', '활성 소속을 확인할 수 없습니다');
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다');
  } finally {
    client?.release();
  }
}
