import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { HelpdeskActInput } from './types';

export async function actHelpdesk(
  client: PoolClient,
  companyId: string,
  memberId: string,
  ticketId: string,
  input: HelpdeskActInput
) {
  const ticketRes = await client.query(
    `SELECT id, ticket_no, requester_id, subject, priority, status
     FROM app.helpdesk_ticket
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [ticketId, companyId]
  );

  if (ticketRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '헬프데스크 티켓을 찾을 수 없습니다');
  }

  const ticket = ticketRes.rows[0];

  if (input.action === 'ASSIGN' || input.action === 'REASSIGN') {
    if (ticket.status === 'CLOSED' || ticket.status === 'CANCELLED') {
      throw new HttpError(
        409,
        'CONFLICT',
        '마감되거나 취소된 헬프데스크 티켓은 배정/재배정할 수 없습니다'
      );
    }
    if (!input.assignee_id) {
      throw new HttpError(400, 'BAD_REQUEST', '담당자(assignee_id)가 지정되지 않았습니다');
    }

    const memberCheck = await client.query(
      `SELECT id FROM app.member WHERE id = $1::uuid AND company_id = $2::uuid`,
      [input.assignee_id, companyId]
    );
    if (memberCheck.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '해당 회사의 구성원을 찾을 수 없습니다');
    }

    // 기존 진행 중인 배정 이력 종료
    await client.query(
      `UPDATE app.helpdesk_assignment
       SET ended_at = clock_timestamp()
       WHERE ticket_id = $1::uuid AND company_id = $2::uuid AND ended_at IS NULL`,
      [ticketId, companyId]
    );

    // 새 배정 이력 등록
    await client.query(
      `INSERT INTO app.helpdesk_assignment (
         id, company_id, ticket_id, assignee_id, assigned_at
       ) VALUES (
         app.uuidv7(), $1::uuid, $2::uuid, $3::uuid, clock_timestamp()
       )`,
      [companyId, ticketId, input.assignee_id]
    );

    const updateRes = await client.query(
      `UPDATE app.helpdesk_ticket
       SET status = 'ASSIGNED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [ticketId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'START') {
    if (ticket.status !== 'ASSIGNED') {
      throw new HttpError(409, 'CONFLICT', '배정(ASSIGNED) 상태의 티켓만 처리 시작할 수 있습니다');
    }
    const updateRes = await client.query(
      `UPDATE app.helpdesk_ticket SET status = 'IN_PROGRESS', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [ticketId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'RESOLVE') {
    if (ticket.status !== 'IN_PROGRESS' && ticket.status !== 'ASSIGNED') {
      throw new HttpError(409, 'CONFLICT', '진행 중인 티켓만 해결(RESOLVED) 처리할 수 있습니다');
    }
    const updateRes = await client.query(
      `UPDATE app.helpdesk_ticket SET status = 'RESOLVED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [ticketId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'CLOSE') {
    if (ticket.status === 'CLOSED' || ticket.status === 'CANCELLED') {
      throw new HttpError(409, 'CONFLICT', '이미 마감되었거나 취소된 티켓입니다');
    }
    // 마감 시 기존 배정 종료
    await client.query(
      `UPDATE app.helpdesk_assignment
       SET ended_at = clock_timestamp()
       WHERE ticket_id = $1::uuid AND company_id = $2::uuid AND ended_at IS NULL`,
      [ticketId, companyId]
    );
    const updateRes = await client.query(
      `UPDATE app.helpdesk_ticket SET status = 'CLOSED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [ticketId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'REOPEN') {
    if (ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED') {
      throw new HttpError(409, 'CONFLICT', '해결 또는 마감된 티켓만 재오픈할 수 있습니다');
    }
    const updateRes = await client.query(
      `UPDATE app.helpdesk_ticket SET status = 'OPEN', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid RETURNING *`,
      [ticketId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'COMMENT') {
    if (ticket.status === 'CLOSED') {
      throw new HttpError(409, 'CONFLICT', '마감된 헬프데스크 티켓에는 댓글을 추가할 수 없습니다');
    }
    if (!input.comment || !input.comment.trim()) {
      throw new HttpError(400, 'BAD_REQUEST', '댓글 내용을 입력해야 합니다');
    }

    const commentRes = await client.query(
      `INSERT INTO app.helpdesk_comment (
         id, company_id, ticket_id, author_id, body, is_internal
       ) VALUES (
         app.uuidv7(), $1::uuid, $2::uuid, $3::uuid, $4, $5
       ) RETURNING *`,
      [companyId, ticketId, memberId, input.comment.trim(), input.is_internal ?? false]
    );
    return commentRes.rows[0];
  }

  throw new HttpError(400, 'BAD_REQUEST', '지원하지 않는 헬프데스크 액션입니다');
}
