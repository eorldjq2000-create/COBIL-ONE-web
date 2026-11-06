import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '../http/errors';
import { getTarget } from './targets/registry';

export async function rollbackImportJob(
  client: PoolClient,
  companyId: string,
  memberId: string | null,
  jobId: string
): Promise<{ success: boolean; status: string; result: { cancelled: number } }> {
  const jobRes = await client.query(
    `SELECT * FROM app.import_job WHERE company_id = $1 AND id = $2`,
    [companyId, jobId]
  );
  if (jobRes.rowCount === 0) {
    throw new HttpError(404, 'NOT_FOUND', '작업을 찾을 수 없습니다');
  }
  const job = jobRes.rows[0];
  if (!['COMPLETED', 'PARTIAL'].includes(job.status)) {
    throw new HttpError(409, 'INVALID_STATE', '되돌릴 수 없는 상태입니다');
  }

  const target = getTarget(job.target_type);
  const rowsRes = await client.query(
    `SELECT id, row_no, target_id
     FROM app.import_row
     WHERE company_id = $1 AND import_job_id = $2 AND status = 'IMPORTED'
     ORDER BY row_no ASC`,
    [companyId, jobId]
  );
  const importedRows = rowsRes.rows;

  const inUseRowNos: number[] = [];
  for (const row of importedRows) {
    if (!row.target_id) continue;
    const refRes = await client.query(
      `SELECT app.count_references($1::regclass, $2, $3) as ref_count`,
      [target.table, companyId, row.target_id]
    );
    const count = parseInt(refRes.rows[0].ref_count || '0', 10);
    if (count > 0) {
      inUseRowNos.push(Number(row.row_no));
    }
  }

  if (inUseRowNos.length > 0) {
    throw new HttpError(409, 'TARGET_IN_USE', JSON.stringify({ rows: inUseRowNos }));
  }

  const rollbackId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.import_rollback (
       id, company_id, import_job_id, requested_at, status, created_by, updated_by
     ) VALUES (
       $1, $2, $3, clock_timestamp(), 'RUNNING', $4, $4
     )`,
    [rollbackId, companyId, jobId, memberId]
  );

  for (const row of importedRows) {
    await target.cancel(
      client,
      companyId,
      memberId,
      row.target_id,
      `가져오기 되돌리기 ${jobId}`
    );
    await client.query(
      `UPDATE app.import_row
       SET status = 'ROLLED_BACK', updated_at = clock_timestamp(), updated_by = $1
       WHERE id = $2`,
      [memberId, row.id]
    );
  }

  await client.query(
    `UPDATE app.import_job
     SET status = 'ROLLED_BACK', updated_at = clock_timestamp(), updated_by = $1
     WHERE company_id = $2 AND id = $3`,
    [memberId, companyId, jobId]
  );

  await client.query(
    `UPDATE app.import_rollback
     SET completed_at = clock_timestamp(),
         status = 'COMPLETED',
         result = jsonb_build_object('cancelled', $1::int),
         updated_at = clock_timestamp(),
         updated_by = $2
     WHERE id = $3`,
    [importedRows.length, memberId, rollbackId]
  );

  return {
    success: true,
    status: 'ROLLED_BACK',
    result: { cancelled: importedRows.length },
  };
}
