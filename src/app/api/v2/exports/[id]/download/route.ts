import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { ALLOWED_EXPORT_TABLES } from '@/app/api/v2/exports/route';
import { recordDownload } from '@/server/audit/recordAccess';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'data_export',
  requireMfa: true,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const exportId = params.id;

    const jobRes = await client.query(
      `SELECT *,
              (expires_at IS NOT NULL AND expires_at <= clock_timestamp()) AS is_expired
       FROM app.data_export_job
       WHERE company_id = $1 AND id = $2
       FOR UPDATE`,
      [companyId, exportId]
    );

    if (jobRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '반출 작업을 찾을 수 없습니다');
    }

    const job = jobRes.rows[0];

    if (job.status === 'EXPIRED' || job.is_expired) {
      if (job.status !== 'EXPIRED') {
        await client.query(
          `UPDATE app.data_export_job SET status = 'EXPIRED', updated_at = clock_timestamp() WHERE id = $1`,
          [exportId]
        );
      }
      throw new HttpError(410, 'EXPIRED', '만료된 반출 작업입니다');
    }

    if (!['REQUESTED', 'READY', 'DOWNLOADED'].includes(job.status)) {
      throw new HttpError(409, 'CONFLICT', `다운로드할 수 없는 상태입니다: ${job.status}`);
    }

    const scope = typeof job.scope === 'string' ? JSON.parse(job.scope) : job.scope;
    const tables: string[] = scope.tables || [];

    const exportData: Record<string, any[]> = {};
    for (const table of tables) {
      if ((ALLOWED_EXPORT_TABLES as readonly string[]).includes(table)) {
        const tableRes = await client.query(
          `SELECT * FROM app.${table} WHERE company_id = $1`,
          [companyId]
        );
        exportData[table] = tableRes.rows;
      }
    }

    if (job.status !== 'DOWNLOADED') {
      await client.query(
        `UPDATE app.data_export_job
         SET status = 'DOWNLOADED',
             ready_at = COALESCE(ready_at, clock_timestamp()),
             downloaded_at = clock_timestamp(),
             expires_at = clock_timestamp() + interval '7 days',
             updated_at = clock_timestamp()
         WHERE id = $1`,
        [exportId]
      );
    }

    await recordDownload(client, 'data_export', exportId);

    return exportData;
  },
});
