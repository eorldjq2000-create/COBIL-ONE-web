import crypto from 'node:crypto';
import { getPool } from '@/server/db/pool';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { formatErrorResponse, httpErrorResponse, HttpError } from '@/server/http/errors';
import { acceptInviteSchema } from '@/server/portal/w4/schemas';
import { acceptPortalInvite, PORTAL_INVITE_ERROR_MESSAGES } from '@/server/portal/w4/invites';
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

    const r = await acceptPortalInvite(client, parseResult.data.token, authUser.id);
    const requestHash = computeRequestHash(rawText);

    if (r.ok) {
      await client.query('SELECT app.portal_begin_request($1::uuid, $2::uuid, $3::uuid)', [
        authUser.id,
        r.principal_id,
        r.company_id,
      ]);
      const idem = await acquireOrWaitIdempotentRecord(client, r.company_id, idempotencyKey, requestHash);
      if (idem.action === 'CACHED') {
        await client.query('ROLLBACK');
        return new Response(JSON.stringify(idem.body), {
          status: idem.status,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      const result = { principal_id: r.principal_id, company_id: r.company_id, party_id: r.party_id };
      await saveIdempotentRecord(client, r.company_id, idempotencyKey, {
        requestHash,
        responseStatus: 200,
        responseBody: result,
      });
      await client.query('COMMIT');
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    if (!r.ok && r.error === 'INVITE_ALREADY_USED' && r.company_id && r.principal_id) {
      await client.query('SELECT app.portal_begin_request($1::uuid, $2::uuid, $3::uuid)', [
        authUser.id,
        r.principal_id,
        r.company_id,
      ]);
      const idem = await acquireOrWaitIdempotentRecord(client, r.company_id, idempotencyKey, requestHash);
      if (idem.action === 'CACHED') {
        await client.query('COMMIT');
        return new Response(JSON.stringify(idem.body), {
          status: idem.status,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
      await client.query('ROLLBACK');
      return httpErrorResponse(
        new HttpError(400, 'INVITE_ALREADY_USED', PORTAL_INVITE_ERROR_MESSAGES.INVITE_ALREADY_USED)
      );
    }

    if (!r.ok && r.error === 'INVITE_EXPIRED') {
      await client.query('COMMIT');
      return httpErrorResponse(
        new HttpError(400, 'INVITE_EXPIRED', PORTAL_INVITE_ERROR_MESSAGES.INVITE_EXPIRED)
      );
    }

    await client.query('ROLLBACK');
    return httpErrorResponse(
      new HttpError(400, r.error, PORTAL_INVITE_ERROR_MESSAGES[r.error])
    );
  } catch (error: unknown) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
    }
    return httpErrorResponse(error);
  } finally {
    if (client) client.release();
  }
}
