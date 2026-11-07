import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import type { ActApprovalInput, ApprovalInstanceRow } from './types';
import { processActDecision } from './decision';

export async function actApproval(ctx: RouteContext<ActApprovalInput>) {
  const { client, companyId, memberId, input } = ctx;

  // 인스턴스 단위 직렬화 락 획득 (동시 승인 경합 방지)
  await client.query(
    `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
    [`approval:${input.instance_id}`]
  );

  const instRes = await client.query<ApprovalInstanceRow>(
    `SELECT id, company_id, definition_id, document_type, document_id, requester_id, status, row_version
     FROM app.approval_instance
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, input.instance_id]
  );

  if (!instRes.rows.length) {
    throw new HttpError(404, 'NOT_FOUND', '결재 인스턴스를 찾을 수 없습니다');
  }

  const instance = instRes.rows[0];
  if (instance.status !== 'IN_PROGRESS') {
    throw new HttpError(409, 'INVALID_STATUS', '진행 중인 결재만 처리할 수 있습니다');
  }

  if (input.expected_version !== undefined && Number(instance.row_version) !== input.expected_version) {
    throw new HttpError(409, 'VERSION_CONFLICT', '결재 인스턴스 버전이 일치하지 않습니다');
  }

  if (input.action === 'WITHDRAW') {
    if (instance.requester_id !== memberId) {
      throw new HttpError(403, 'FORBIDDEN', '회수는 기안자만 가능합니다');
    }

    const approvedCount = await client.query<{ cnt: number }>(
      `SELECT count(*)::int as cnt FROM app.approval_step_instance
       WHERE company_id = $1 AND approval_instance_id = $2 AND status = 'APPROVED'`,
      [companyId, instance.id]
    );

    if (approvedCount.rows[0].cnt > 0) {
      throw new HttpError(409, 'CANNOT_WITHDRAW_AFTER_APPROVAL', '이미 승인된 단계가 있어 회수할 수 없습니다');
    }

    await client.query(
      `UPDATE app.approval_instance
       SET status = 'WITHDRAWN', updated_at = clock_timestamp(), updated_by = $2, row_version = row_version + 1
       WHERE id = $1`,
      [instance.id, memberId]
    );
    await client.query(
      `UPDATE app.approval_step_instance
       SET status = 'SKIPPED', completed_at = clock_timestamp()
       WHERE company_id = $1 AND approval_instance_id = $2 AND status IN ('ACTIVE', 'WAITING')`,
      [companyId, instance.id]
    );
    await client.query(
      `INSERT INTO app.approval_action (company_id, approval_instance_id, actor_id, action, channel, comment)
       VALUES ($1, $2, $3, 'WITHDRAW', 'API', $4)`,
      [companyId, instance.id, memberId, input.comment ?? null]
    );

    return { success: true, instance_id: instance.id, status: 'WITHDRAWN' };
  }

  return processActDecision(client, companyId, memberId, instance, input.action, input.comment);
}
