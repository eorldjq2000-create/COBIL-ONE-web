import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { getObjectStore } from '../storage/objectStore';
import { nowKstIso } from './csvUtils';
import { dumpTablesToZip, getEligibleCompanyTables, getExcludedCompanyTables, DumpTablesOptions } from './tableExporter';
import type { CompanyExportJobRow, CompanyExportManifest, CreateCompanyExportInput } from './types';

export { getEligibleCompanyTables, getExcludedCompanyTables } from './tableExporter';

export async function createCompanyExportJob(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  userId: string,
  input: CreateCompanyExportInput
): Promise<CompanyExportJobRow> {
  const jobId = crypto.randomUUID();
  const tables = input.tables || input.scope?.tables || [];
  const scope = { tables };

  const insertRes = await client.query(
    `INSERT INTO app.company_export_job (
      id, company_id, branch_id, requested_by, scope, status, format, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, 'QUEUED', 'CSV_ZIP', clock_timestamp(), clock_timestamp())
    RETURNING *`,
    [jobId, companyId, branchId, userId, JSON.stringify(scope)]
  );
  return insertRes.rows[0];
}

export async function processCompanyExport(
  client: PoolClient,
  jobId: string,
  companyId: string,
  options?: DumpTablesOptions
): Promise<CompanyExportJobRow> {
  await client.query(
    `UPDATE app.company_export_job
     SET status = 'RUNNING', updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $2`,
    [jobId, companyId]
  );

  let hasSavepoint = false;
  try {
    await client.query('SAVEPOINT export_process_sp');
    hasSavepoint = true;

    const jobRes = await client.query(
      `SELECT * FROM app.company_export_job WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );
    const job = jobRes.rows[0];
    const scope = typeof job.scope === 'string' ? JSON.parse(job.scope) : job.scope || {};
    const eligibleTables = await getEligibleCompanyTables(client);
    const excludedTables = await getExcludedCompanyTables(client);

    const targetTables: string[] =
      Array.isArray(scope.tables) && scope.tables.length > 0
        ? scope.tables.filter((t: string) => eligibleTables.includes(t))
        : eligibleTables;

    const { zip, manifestTables, totalRows } = await dumpTablesToZip(client, companyId, targetTables, options);

    const manifest: CompanyExportManifest = {
      exportId: jobId,
      companyId,
      schemaVersion: '0038',
      generatedAtKst: nowKstIso(),
      status: 'DONE',
      tables: manifestTables,
      totalRows,
      checksum: '',
      format: 'CSV_ZIP',
      excluded_tables: excludedTables,
    };

    zip.file('manifest.json', JSON.stringify(manifest, null, 2));

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      streamFiles: true,
    });
    const checksum = crypto.createHash('sha256').update(zipBuffer).digest('hex');
    manifest.checksum = checksum;

    const objectStore = getObjectStore();
    const objectKey = `exports/company/${companyId}/${jobId}.zip`;
    await objectStore.put(objectKey, new Uint8Array(zipBuffer), 'application/zip');

    const updateRes = await client.query(
      `UPDATE app.company_export_job
       SET status = 'DONE',
           file_object_key = $1,
           file_size_bytes = $2,
           checksum = $3,
           manifest = $4,
           expires_at = clock_timestamp() + interval '7 days',
           updated_at = clock_timestamp()
       WHERE id = $5 AND company_id = $6
       RETURNING *`,
      [objectKey, zipBuffer.byteLength, checksum, JSON.stringify(manifest), jobId, companyId]
    );

    return updateRes.rows[0];
  } catch (err: any) {
    if (hasSavepoint) {
      await client.query('ROLLBACK TO SAVEPOINT export_process_sp').catch(() => {});
    }
    try {
      await client.query(
        `UPDATE app.company_export_job
         SET status = 'FAILED',
             error_message = 'EXPORT_FAILED',
             updated_at = clock_timestamp()
         WHERE id = $1 AND company_id = $2`,
        [jobId, companyId]
      );
    } catch (updateErr) {
      console.error('[processCompanyExport] failed to mark job as FAILED', updateErr);
    }
    throw err;
  }
}

export async function getCompanyExportJob(
  client: PoolClient,
  jobId: string,
  companyId: string,
  forUpdate = false
): Promise<CompanyExportJobRow | null> {
  const query = `
    SELECT *, (expires_at IS NOT NULL AND expires_at <= clock_timestamp()) AS is_expired
    FROM app.company_export_job
    WHERE id = $1 AND company_id = $2
    ${forUpdate ? 'FOR UPDATE' : ''}
  `;
  const res = await client.query(query, [jobId, companyId]);
  if (res.rows.length === 0) return null;

  const job = res.rows[0];
  if (job.is_expired && job.status !== 'EXPIRED') {
    await client.query(
      `UPDATE app.company_export_job
       SET status = 'EXPIRED', updated_at = clock_timestamp()
       WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );
    job.status = 'EXPIRED';
  }
  return job;
}
