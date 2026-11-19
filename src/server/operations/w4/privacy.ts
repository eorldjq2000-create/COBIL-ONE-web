import crypto from 'node:crypto';
import type { Client } from 'pg';

export interface CreatePrivacyRequestOptions {
  request_type: 'ACCESS' | 'CORRECTION' | 'DELETION' | 'SUSPENSION';
  subject_email?: string;
  subject_email_hash?: string;
  due_at?: string;
  memo?: string;
}

export async function createPrivacyRequest(
  client: Client,
  companyId: string,
  memberId: string | null,
  options: CreatePrivacyRequestOptions
) {
  // 이메일 원문 대신 SHA-256 단방향 해시만 보관
  const emailHash =
    options.subject_email_hash ||
    crypto.createHash('sha256').update(options.subject_email!.trim().toLowerCase()).digest('hex');

  const defaultDue = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString();
  const dueAt = options.due_at || defaultDue;
  const requestId = crypto.randomUUID();

  const res = await client.query(
    `INSERT INTO app.privacy_request (
      id, company_id, request_type, subject_email_hash, received_at, due_at, status, created_by, memo
    ) VALUES ($1, $2, $3, $4, clock_timestamp(), $5, 'RECEIVED', $6, $7)
    RETURNING id, request_type, received_at, due_at, status, memo`,
    [requestId, companyId, options.request_type, emailHash, dueAt, memberId, options.memo || null]
  );

  return res.rows[0];
}

export async function listPrivacyRequests(
  client: Client,
  companyId: string,
  status?: string
) {
  const params: unknown[] = [companyId];
  let where = 'company_id = $1 AND cancelled_at IS NULL';

  if (status) {
    params.push(status);
    where += ` AND status = $${params.length}`;
  }

  // subject_email_hash는 hidden 열로 취급하여 응답에서 제외
  const res = await client.query(
    `SELECT id, request_type, received_at, due_at, status, handled_by, memo
     FROM app.privacy_request
     WHERE ${where}
     ORDER BY due_at ASC`,
    params
  );

  return res.rows;
}
