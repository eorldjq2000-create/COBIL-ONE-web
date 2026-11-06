import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '../http/errors';
import { getTarget } from './targets/registry';

export async function runImportJob(
  client: PoolClient,
  companyId: string,
  memberId: string | null,
  jobId: string
): Promise<{ imported: number; failed: number; status: string }> {
  const jobRes = await client.query(
    `SELECT * FROM app.import_job WHERE company_id = $1 AND id = $2`,
    [companyId, jobId]
  );
  if (jobRes.rowCount === 0) {
    throw new HttpError(404, 'NOT_FOUND', '작업을 찾을 수 없습니다');
  }
  const job = jobRes.rows[0];
  if (!['PREVIEW_READY', 'PARTIAL'].includes(job.status)) {
    throw new HttpError(409, 'INVALID_STATE', '가져오기를 실행할 수 없는 상태입니다');
  }

  const transRes = await client.query(
    `UPDATE app.import_job
     SET status = 'IMPORTING', updated_at = clock_timestamp(), updated_by = $1
     WHERE company_id = $2 AND id = $3 AND status IN ('PREVIEW_READY', 'PARTIAL')
     RETURNING id`,
    [memberId, companyId, jobId]
  );
  if (transRes.rowCount === 0) {
    throw new HttpError(409, 'INVALID_STATE', '상태 전이에 실패했습니다');
  }

  const target = getTarget(job.target_type);
  const rowsRes = await client.query(
    `SELECT id, row_no, normalized_data
     FROM app.import_row
     WHERE company_id = $1 AND import_job_id = $2 AND status = 'VALID'
     ORDER BY row_no ASC`,
    [companyId, jobId]
  );

  let runImported = 0;
  let runFailed = 0;

  for (const row of rowsRes.rows) {
    const sp = `sp_row_${row.row_no}`;
    await client.query(`SAVEPOINT ${sp}`);
    try {
      const targetId = await target.insert(client, companyId, memberId, row.normalized_data);
      await client.query(`RELEASE SAVEPOINT ${sp}`);
      await client.query(
        `UPDATE app.import_row
         SET status = 'IMPORTED', target_id = $1, updated_at = clock_timestamp(), updated_by = $2
         WHERE id = $3`,
        [targetId, memberId, row.id]
      );
      runImported++;
    } catch (err: any) {
      await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
      const pgCode = err.code || 'UNKNOWN';
      const errorCode = `INSERT_FAILED_${pgCode}`;
      await client.query(
        `UPDATE app.import_row
         SET status = 'FAILED', validation_errors = jsonb_build_array($1::text),
             updated_at = clock_timestamp(), updated_by = $2
         WHERE id = $3`,
        [errorCode, memberId, row.id]
      );
      runFailed++;
    }
  }

  const countsRes = await client.query(
    `SELECT
       count(*) as total_cnt,
       count(*) filter (where status = 'IMPORTED') as imported_cnt,
       count(*) filter (where status = 'FAILED') as failed_cnt
     FROM app.import_row
     WHERE company_id = $1 AND import_job_id = $2`,
    [companyId, jobId]
  );

  const totalRows = parseInt(countsRes.rows[0].total_cnt, 10);
  const totalImported = parseInt(countsRes.rows[0].imported_cnt, 10);
  const totalFailed = parseInt(countsRes.rows[0].failed_cnt, 10);

  let nextStatus: string;
  if (totalImported === totalRows && totalRows > 0) {
    nextStatus = 'COMPLETED';
  } else if (totalImported > 0) {
    nextStatus = 'PARTIAL';
  } else {
    nextStatus = 'FAILED';
  }

  await client.query(
    `UPDATE app.import_job
     SET status = $1, valid_rows = 0, failed_rows = $2,
         updated_at = clock_timestamp(), updated_by = $3
     WHERE company_id = $4 AND id = $5`,
    [nextStatus, totalFailed, memberId, companyId, jobId]
  );

  await client.query(
    `INSERT INTO app.import_reconciliation (
       id, company_id, import_job_id, metric, source_value, imported_value, created_by, updated_by
     ) VALUES (
       $1, $2, $3, 'rows', $4, $5, $6, $6
     ) ON CONFLICT (company_id, import_job_id, metric)
     DO UPDATE SET
       source_value = EXCLUDED.source_value,
       imported_value = EXCLUDED.imported_value,
       updated_at = clock_timestamp(),
       updated_by = EXCLUDED.updated_by`,
    [crypto.randomUUID(), companyId, jobId, totalRows, totalImported, memberId]
  );

  return { imported: runImported, failed: runFailed, status: nextStatus };
}
