import crypto from 'node:crypto';
import type { Client } from 'pg';
import { todayKst } from '../../time/kstDate';

export async function createSupportTicket(
  client: Client,
  companyId: string,
  requesterId: string,
  subject: string,
  priority: string,
  content: string
) {
  const dateStr = todayKst().replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const ticketNo = `HD-${dateStr}-${suffix}`;
  const ticketId = crypto.randomUUID();

  const res = await client.query(
    `INSERT INTO app.helpdesk_ticket (
      id, company_id, ticket_no, requester_id, subject, priority, content, status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'OPEN')
    RETURNING id, ticket_no, subject, priority, content, status, created_at`,
    [ticketId, companyId, ticketNo, requesterId, subject, priority, content]
  );

  return res.rows[0];
}

export async function listSupportTickets(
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

  const res = await client.query(
    `SELECT id, ticket_no, subject, priority, status, created_at
     FROM app.helpdesk_ticket
     WHERE ${where}
     ORDER BY created_at DESC`,
    params
  );

  return res.rows;
}

export async function getTicketComments(
  client: Client,
  companyId: string,
  ticketId: string,
  isOperator = false
) {
  const internalFilter = isOperator ? '' : 'AND is_internal = false';

  const res = await client.query(
    `SELECT id, author_id, body, is_internal, created_at
     FROM app.helpdesk_comment
     WHERE ticket_id = $1 AND company_id = $2 ${internalFilter}
     ORDER BY created_at ASC`,
    [ticketId, companyId]
  );

  return res.rows;
}
