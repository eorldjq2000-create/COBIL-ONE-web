import crypto from 'node:crypto';
import { getPool } from '@/server/db/pool';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { acceptInviteSchema } from '@/server/portal/w4/schemas';
import { acceptPortalInvite } from '@/server/portal/w4/invites';
import { computeRequestHash, acquireOrWaitIdempotentRecord, saveIdempotentRecord } from '@/server/http/idempotency';

export async function POST(req: Request): Promise<Response> {
  let client: any = null;
  try {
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

    const idempotencyKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      return formatErrorResponse(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요합니다');
    }

    const rawText = await req.text();
    let jsonBody: any = {};
    if (rawText.trim()) {
      try {
        jsonBody = JSON.parse(rawText);
      } catch {
        return formatErrorResponse(400, 'INVALID_JSON', '올바른 JSON 형식이 아닙니다');
      }
    }

    const parseResult = acceptInviteSchema.safeParse(jsonBody);
    if (!parseResult.success) {
      return formatErrorResponse(400, 'VALIDATION_ERROR', '초대 토큰 형식이 올바르지 않습니다');
    }

    const pool = getPool();
    client = await pool.connect();
    await client.query('BEGIN');

    const tokenHash = crypto.createHash('sha256').update(parseResult.data.token).digest();
    const probeRes = await client.query(
      `SELECT company_id FROM app.portal_invite WHERE token_hash = $1`,
      [tokenHash]
    );
    const companyId = probeRes.rows[0]?.company_id;
    const requestHash = computeRequestHash(rawText);

    if (companyId) {
      const idempRec = await acquireOrWaitIdempotentRecord(client, companyId, idempotencyKey, requestHash);
      if (idempRec.action === 'CACHED') {
        await client.query('COMMIT');
        return new Response(JSON.stringify(idempRec.body), {
          status: idempRec.status,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
    }

    const result = await acceptPortalInvite(client, parseResult.data.token, authUser.id);

    if (result.company_id) {
      await saveIdempotentRecord(client, result.company_id, idempotencyKey, {
        requestHash,
        responseStatus: 200,
        responseBody: result,
      });
    }
    await client.query('COMMIT');

    return new Response(JSON.stringify(result), {
      status: 200,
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
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '초대 수락 처리 중 오류가 발생했습니다');
  } finally {
    if (client) client.release();
  }
}
