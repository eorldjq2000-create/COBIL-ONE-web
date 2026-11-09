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

export async function acceptPortalInvite(
  client: PoolClient,
  token: string,
  authUserId: string
): Promise<{ principal_id: string; company_id: string; party_id: string }> {
  const tokenHash = crypto.createHash('sha256').update(token).digest();

  const inviteRes = await client.query(
    `SELECT id, company_id, party_id, expires_at, status
     FROM app.portal_invite
     WHERE token_hash = $1
     FOR UPDATE`,
    [tokenHash]
  );

  if (inviteRes.rows.length === 0) {
    throw new HttpError(400, 'INVALID_INVITE', '유효하지 않거나 이미 사용된 초대입니다');
  }

  const invite = inviteRes.rows[0];
  if (invite.status !== 'PENDING') {
    throw new HttpError(400, 'INVITE_ALREADY_USED', '이미 처리되었거나 취소된 초대입니다');
  }

  if (new Date(invite.expires_at).getTime() < Date.now()) {
    await client.query(`UPDATE app.portal_invite SET status = 'EXPIRED' WHERE id = $1`, [invite.id]);
    throw new HttpError(400, 'INVITE_EXPIRED', '초대 유효기간이 만료되었습니다');
  }

  await client.query(`UPDATE app.portal_invite SET status = 'ACCEPTED' WHERE id = $1`, [invite.id]);

  const existingPrincipal = await client.query(
    `SELECT id FROM app.portal_principal
     WHERE company_id = $1 AND auth_user_id = $2`,
    [invite.company_id, authUserId]
  );

  let principalId: string;
  if (existingPrincipal.rows.length > 0) {
    principalId = existingPrincipal.rows[0].id;
    await client.query(
      `UPDATE app.portal_principal
       SET party_id = $1, status = 'ACTIVE'
       WHERE id = $2`,
      [invite.party_id, principalId]
    );
  } else {
    principalId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.portal_principal (
        id, company_id, party_id, auth_user_id, status
      ) VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalId, invite.company_id, invite.party_id, authUserId]
    );
  }

  return {
    principal_id: principalId,
    company_id: invite.company_id,
    party_id: invite.party_id,
  };
}

export async function listCompanyInvites(
  client: PoolClient,
  companyId: string,
  partyId?: string
) {
  let query = `SELECT id, party_id, expires_at, status, created_at
               FROM app.portal_invite
               WHERE company_id = $1`;
  const params: any[] = [companyId];
  if (partyId) {
    params.push(partyId);
    query += ` AND party_id = $2`;
  }
  query += ` ORDER BY created_at DESC LIMIT 50`;
  const result = await client.query(query, params);
  return result.rows;
}
