import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'destruction_job',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params } = ctx;
    const jobId = params.id;

    const jobRes = await client.query(
      `SELECT id, status, created_by FROM app.destruction_job
       WHERE company_id = $1 AND id = $2
       FOR UPDATE`,
      [companyId, jobId]
    );

    if (jobRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '파기 작업을 찾을 수 없습니다');
    }

    const job = jobRes.rows[0];
    if (!job.created_by) {
      throw new HttpError(409, 'REQUESTER_UNKNOWN', '요청자 정보가 없습니다');
    }

    if (job.created_by === memberId) {
      throw new HttpError(403, 'SAME_PERSON', '요청자와 승인자는 동일인일 수 없습니다');
    }

    if (job.status !== 'REQUESTED') {
      throw new HttpError(409, 'CONFLICT', `요청(REQUESTED) 상태인 작업만 승인할 수 있습니다 (현재: ${job.status})`);
    }

    const updateRes = await client.query(
      `UPDATE app.destruction_job
       SET status = 'APPROVED', approved_by = $1, updated_at = clock_timestamp()
       WHERE id = $2 AND status = 'REQUESTED'
       RETURNING *`,
      [memberId, jobId]
    );

    if (updateRes.rows.length === 0) {
      throw new HttpError(409, 'CONFLICT', '상태 전이에 실패했습니다');
    }

    return {
      destruction_job: updateRes.rows[0],
    };
  },
});
