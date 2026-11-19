import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { PortalInviteCreatedDto } from './types';

export async function createPortalInvite(
  client: PoolClient,
  companyId: string,
  partyId: string,
  expiresAt: Date | string,
  createdBy?: string | null
): Promise<PortalInviteCreatedDto> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest();
  const inviteId = crypto.randomUUID();
  const exp = typeof expiresAt === 'string' ? new Date(expiresAt) : expiresAt;

  await client.query(
    `INSERT INTO app.portal_invite (
      id, company_id, party_id, token_hash, expires_at, status, created_by
    ) VALUES ($1, $2, $3, $4, $5, 'PENDING', $6)`,
    [inviteId, companyId, partyId, tokenHash, exp.toISOString(), createdBy || null]
  );

  return {
    invite_id: inviteId,
    token,
    expires_at: exp.toISOString(),
    party_id: partyId,
  };
}

export async function revokePortalInvite(
  client: PoolClient,
  inviteId: string,
  companyId: string
): Promise<void> {
  const result = await client.query(
    `UPDATE app.portal_invite
     SET status = 'REVOKED'
     WHERE id = $1 AND company_id = $2 AND status = 'PENDING'
     RETURNING id`,
    [inviteId, companyId]
  );

  if (result.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '취소 가능한 초대를 찾을 수 없습니다');
  }
}

export type PortalInviteAcceptResult =
  | { ok: true; principal_id: string; company_id: string; party_id: string }
  | {
      ok: false;
      error: 'INVALID_INVITE' | 'INVITE_ALREADY_USED' | 'INVITE_EXPIRED';
      company_id?: string;
      principal_id?: string;
    };

export const PORTAL_INVITE_ERROR_MESSAGES = {
  INVALID_INVITE: '유효하지 않거나 이미 사용된 초대입니다',
  INVITE_ALREADY_USED: '이미 처리되었거나 취소된 초대입니다',
  INVITE_EXPIRED: '초대 유효기간이 만료되었습니다',
} as const;

export async function acceptPortalInvite(
  client: PoolClient,
  token: string,
  authUserId: string
): Promise<PortalInviteAcceptResult> {
  const tokenHash = crypto.createHash('sha256').update(token).digest();
  const { rows } = await client.query(
    'SELECT app.accept_portal_invite($1::bytea, $2::uuid) AS r',
    [tokenHash, authUserId]
  );
  return rows[0].r as PortalInviteAcceptResult;
}

export async function listCompanyInvites(
  client: PoolClient,
  companyId: string,
  partyId?: string
) {
  let query = `SELECT id, party_id, expires_at, status, created_at
               FROM app.portal_invite
               WHERE company_id = $1 AND cancelled_at IS NULL`;
  const params: any[] = [companyId];
  if (partyId) {
    params.push(partyId);
    query += ` AND party_id = $2`;
  }
  query += ` ORDER BY created_at DESC LIMIT 50`;
  const result = await client.query(query, params);
  return result.rows;
}
