import crypto from 'node:crypto';
import type { Client } from 'pg';

export interface CreateNoticeOptions {
  title: string;
  body: string;
  severity?: 'INFO' | 'WARN' | 'CRITICAL';
  starts_at?: string;
  ends_at?: string;
}

export async function createSystemNotice(
  client: Client,
  companyId: string,
  authorId: string,
  options: CreateNoticeOptions
) {
  const noticeId = crypto.randomUUID();
  const startsAt = options.starts_at ? new Date(options.starts_at) : new Date();
  const endsAt = options.ends_at ? new Date(options.ends_at) : null;
  const severity = options.severity || 'INFO';

  const res = await client.query(
    `INSERT INTO app.system_notice (
      id, company_id, title, body, severity, starts_at, ends_at, status, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'ACTIVE', $8)
    RETURNING id, title, body, severity, starts_at, ends_at, status, created_at`,
    [noticeId, companyId, options.title, options.body, severity, startsAt, endsAt, authorId]
  );

  return res.rows[0];
}

export async function listActiveSystemNotices(
  client: Client,
  companyId: string
) {
  const res = await client.query(
    `SELECT id, title, body, severity, starts_at, ends_at
     FROM app.system_notice
     WHERE company_id = $1
       AND status = 'ACTIVE'
       AND cancelled_at IS NULL
       AND starts_at <= clock_timestamp()
       AND (ends_at IS NULL OR ends_at >= clock_timestamp())
     ORDER BY starts_at DESC`,
    [companyId]
  );

  return res.rows;
}
