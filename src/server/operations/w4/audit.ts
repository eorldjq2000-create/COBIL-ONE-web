import type { Client } from 'pg';
import type { AuditQueryOptions, AccessLogQueryOptions } from './types';

export async function queryAuditEvents(
  client: Client,
  companyId: string,
  options: AuditQueryOptions
) {
  const params: unknown[] = [companyId];
  let where = 'company_id = $1';

  if (options.actorId) {
    params.push(options.actorId);
    where += ` AND actor_id = $${params.length}`;
  }
  if (options.resourceType) {
    params.push(options.resourceType);
    where += ` AND resource_type = $${params.length}`;
  }
  if (options.action) {
    params.push(options.action);
    where += ` AND action = $${params.length}`;
  }
  if (options.from) {
    params.push(options.from);
    where += ` AND occurred_at >= $${params.length}::timestamptz`;
  }
  if (options.to) {
    params.push(options.to);
    where += ` AND occurred_at <= $${params.length}::timestamptz`;
  }
  if (options.branchId) {
    params.push(options.branchId);
    where += ` AND branch_id = $${params.length}`;
  }
  if (options.q) {
    const escaped = options.q.replace(/[\\%_]/g, '\\$&');
    params.push(`%${escaped}%`);
    const qIdx = params.length;
    where += ` AND (action ILIKE $${qIdx} OR resource_type ILIKE $${qIdx} OR diff_summary::text ILIKE $${qIdx})`;
  }

  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  params.push(limit, offset);

  // 허용 열만 조회 (ip_hash 등 민감 원문 값 및 해시 제외)
  const res = await client.query(
    `SELECT id, actor_id, impersonator_id, action, resource_type,
            resource_id, diff_summary, request_id, occurred_at,
            branch_id, encode(after_hash, 'hex') AS after_hash_hex
     FROM app.audit_event
     WHERE ${where}
     ORDER BY occurred_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return res.rows;
}

export async function queryAccessLogs(
  client: Client,
  companyId: string,
  options: AccessLogQueryOptions
) {
  const params: unknown[] = [companyId];
  let where = 'company_id = $1';

  if (options.actorId) {
    params.push(options.actorId);
    where += ` AND actor_id = $${params.length}`;
  }
  if (options.resourceType) {
    params.push(options.resourceType);
    where += ` AND resource_type = $${params.length}`;
  }
  if (options.accessType) {
    params.push(options.accessType);
    where += ` AND access_type = $${params.length}`;
  }
  if (options.from) {
    params.push(options.from);
    where += ` AND occurred_at >= $${params.length}::timestamptz`;
  }
  if (options.to) {
    params.push(options.to);
    where += ` AND occurred_at <= $${params.length}::timestamptz`;
  }

  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  params.push(limit, offset);

  const res = await client.query(
    `SELECT id, actor_id, impersonator_id, session_id, access_type,
            resource_type, resource_id, request_id, occurred_at
     FROM app.access_log
     WHERE ${where}
     ORDER BY occurred_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return res.rows;
}
