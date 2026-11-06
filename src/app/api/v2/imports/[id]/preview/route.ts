import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'import_job',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, params, req } = ctx;
    const jobId = params?.id;

    const jobRes = await client.query(
      `SELECT id FROM app.import_job WHERE company_id = $1 AND id = $2`,
      [companyId, jobId]
    );
    if (jobRes.rowCount === 0) {
      throw new HttpError(404, 'NOT_FOUND', '작업을 찾을 수 없습니다');
    }

    const url = new URL(req.url);
    const statusParam = url.searchParams.get('status');
    const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10));
    const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10)));

    let rowsQuery = `
      SELECT row_no, normalized_data, validation_errors, status
      FROM app.import_row
      WHERE company_id = $1 AND import_job_id = $2
    `;
    let countQuery = `
      SELECT count(*) as total
      FROM app.import_row
      WHERE company_id = $1 AND import_job_id = $2
    `;
    const queryParams: any[] = [companyId, jobId];

    if (statusParam) {
      queryParams.push(statusParam);
      rowsQuery += ` AND status = $3`;
      countQuery += ` AND status = $3`;
    }

    queryParams.push(limit, offset);
    rowsQuery += ` ORDER BY row_no ASC LIMIT $${queryParams.length - 1} OFFSET $${queryParams.length}`;

    const [rowsRes, countRes] = await Promise.all([
      client.query(rowsQuery, queryParams),
      client.query(countQuery, statusParam ? [companyId, jobId, statusParam] : [companyId, jobId]),
    ]);

    const total = parseInt(countRes.rows[0].total, 10);
    const rows = rowsRes.rows.map((r) => ({
      row_no: Number(r.row_no),
      normalized_data: r.normalized_data,
      validation_errors: r.validation_errors,
      status: r.status,
    }));

    return { rows, total };
  },
});
