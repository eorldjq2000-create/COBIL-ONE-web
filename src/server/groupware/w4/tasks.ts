import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { TaskActInput } from './types';

export async function actCollaborationTask(
  client: PoolClient,
  companyId: string,
  _memberId: string,
  taskId: string,
  input: TaskActInput
) {
  const taskRes = await client.query(
    `SELECT id, title, assignee_id, due_date, status
     FROM app.collaboration_task
     WHERE id = $1::uuid AND company_id = $2::uuid
     FOR UPDATE`,
    [taskId, companyId]
  );

  if (taskRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '협업 작업을 찾을 수 없습니다');
  }

  const task = taskRes.rows[0];

  if (input.action === 'START') {
    if (task.status !== 'TODO') {
      throw new HttpError(409, 'CONFLICT', '대기(TODO) 상태의 작업만 시작할 수 있습니다');
    }
    const updateRes = await client.query(
      `UPDATE app.collaboration_task
       SET status = 'IN_PROGRESS', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid
       RETURNING *`,
      [taskId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'COMPLETE') {
    if (task.status === 'DONE' || task.status === 'CANCELLED') {
      throw new HttpError(409, 'CONFLICT', '이미 완료되거나 취소된 작업입니다');
    }
    const updateRes = await client.query(
      `UPDATE app.collaboration_task
       SET status = 'DONE', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid
       RETURNING *`,
      [taskId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'CANCEL') {
    if (task.status === 'DONE' || task.status === 'CANCELLED') {
      throw new HttpError(409, 'CONFLICT', '이미 완료되거나 취소된 작업입니다');
    }
    const updateRes = await client.query(
      `UPDATE app.collaboration_task
       SET status = 'CANCELLED', updated_at = clock_timestamp()
       WHERE id = $1::uuid AND company_id = $2::uuid
       RETURNING *`,
      [taskId, companyId]
    );
    return updateRes.rows[0];
  }

  if (input.action === 'REASSIGN') {
    if (task.status === 'DONE' || task.status === 'CANCELLED') {
      throw new HttpError(409, 'CONFLICT', '종료되거나 취소된 작업은 재배정할 수 없습니다');
    }
    if (input.assignee_id) {
      const memberRes = await client.query(
        `SELECT id FROM app.member WHERE id = $1::uuid AND company_id = $2::uuid`,
        [input.assignee_id, companyId]
      );
      if (memberRes.rows.length === 0) {
        throw new HttpError(404, 'NOT_FOUND', '해당 회사의 구성원을 찾을 수 없습니다');
      }
    }
    const updateRes = await client.query(
      `UPDATE app.collaboration_task
       SET assignee_id = $1, updated_at = clock_timestamp()
       WHERE id = $2::uuid AND company_id = $3::uuid
       RETURNING *`,
      [input.assignee_id ?? null, taskId, companyId]
    );
    return updateRes.rows[0];
  }

  throw new HttpError(400, 'BAD_REQUEST', '지원하지 않는 협업 작업 액션입니다');
}
