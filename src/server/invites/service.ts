import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getPool } from '../db/pool';
import { HttpError } from '../http/errors';
import type { AcceptInviteInput, CreateInviteInput } from './schema';

export type AcceptedInvite = { ok: true; company_id: string; member_id: string; membership_id: string };
export type InviteAcceptance = AcceptedInvite | { ok: false; error: 'INVITE_INVALID' };

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

function rethrowManagementError(error: unknown): never {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  if (code === '42501') throw new HttpError(403, 'FORBIDDEN', '초대 관리 권한이 없습니다');
  if (code === '22023' || code === '23503') {
    throw new HttpError(400, 'VALIDATION_ERROR', '초대 입력값이 올바르지 않습니다');
  }
  if (code === 'P0002') throw new HttpError(404, 'NOT_FOUND', '초대를 찾을 수 없습니다');
  if (code === '23505' || code === '23514') {
    throw new HttpError(409, 'CONFLICT', '초대 상태 또는 중복 제약조건을 확인하세요');
  }
  throw error;
}

export async function createInvite(client: PoolClient, input: CreateInviteInput) {
  const token = randomBytes(32).toString('base64url');
  try {
    const created = await client.query<{ invite_id: string }>(
      'SELECT app.create_invite($1::text, $2::uuid, $3::bytea, $4::int) AS invite_id',
      [input.email, input.org_unit_id ?? null, hashToken(token), input.ttl_hours ?? 72],
    );
    const invite_id = created.rows[0].invite_id;
    const expiry = await client.query<{ expires_at: Date }>(
      'SELECT expires_at FROM app.member_invite WHERE id = $1::uuid', [invite_id],
    );
    return { invite_id, token, expires_at: expiry.rows[0].expires_at.toISOString() };
  } catch (error) {
    rethrowManagementError(error);
  }
}

export async function revokeInvite(client: PoolClient, invite_id: string) {
  try {
    await client.query('SELECT app.revoke_invite($1::uuid)', [invite_id]);
    return { ok: true };
  } catch (error) {
    rethrowManagementError(error);
  }
}

export async function acceptInvite(input: AcceptInviteInput, auth: { id: string; email: string }) {
  // A single SQL statement commits the entire function atomically without a tenant context.
  const result = await getPool().query<{ result: InviteAcceptance }>(
    'SELECT app.accept_invite($1::bytea, $2::uuid, $3::text, $4::text) AS result',
    [hashToken(input.token), auth.id, auth.email, input.display_name],
  );
  return result.rows[0].result;
}
