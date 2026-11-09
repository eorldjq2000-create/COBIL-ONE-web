import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'destruction_job',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const jobId = params.id;

    // 1. 작업 기본 정보 조회
    const jobRes = await client.query(
      `SELECT id, job_no, cutoff_at, approved_by, started_at, completed_at, status, created_at
       FROM app.destruction_job
       WHERE company_id = $1 AND id = $2`,
      [companyId, jobId]
    );

    if (jobRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '파기 작업을 찾을 수 없습니다');
    }

    const job = jobRes.rows[0];

    // 2. 항목 통계 집계
    const itemsRes = await client.query<{ status: string; count: string }>(
      `SELECT status, count(*) as count
       FROM app.destruction_item
       WHERE company_id = $1 AND destruction_job_id = $2
       GROUP BY status`,
      [companyId, jobId]
    );

    const counts: Record<string, number> = {
      PENDING: 0,
      BLOCKED: 0,
      DESTROYED: 0,
      FAILED: 0,
    };
    let totalItems = 0;
    for (const row of itemsRes.rows) {
      const c = Number(row.count);
      counts[row.status] = c;
      totalItems += c;
    }

    // 3. 증명서 정보 조회 (발급된 경우)
    const certRes = await client.query(
      `SELECT id, certificate_no, summary, issued_at
       FROM app.destruction_certificate
       WHERE company_id = $1 AND destruction_job_id = $2`,
      [companyId, jobId]
    );

    const certificate = certRes.rows[0] || null;

    return {
      destruction_job: job,
      item_counts: {
        total: totalItems,
        destroyed: counts.DESTROYED,
        blocked: counts.BLOCKED,
        failed: counts.FAILED,
        pending: counts.PENDING,
      },
      certificate,
    };
  },
});
