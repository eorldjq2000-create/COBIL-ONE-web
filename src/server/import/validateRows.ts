import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { getTarget } from './targets/registry';

export async function validateJobRows(
  client: PoolClient,
  companyId: string,
  memberId: string | null,
  jobId: string
): Promise<{ valid_rows: number; failed_rows: number }> {
  const jobRes = await client.query(
    `SELECT * FROM app.import_job WHERE company_id = $1 AND id = $2`,
    [companyId, jobId]
  );
  if (jobRes.rowCount === 0) {
    throw new HttpError(404, 'NOT_FOUND', '작업을 찾을 수 없습니다');
  }
  const job = jobRes.rows[0];
  if (!['MAPPED', 'PARTIAL'].includes(job.status)) {
    throw new HttpError(409, 'INVALID_STATE', '검증 가능한 상태가 아닙니다');
  }
  const isPartial = job.status === 'PARTIAL';

  // VALIDATING 전이
  const transRes = await client.query(
    `UPDATE app.import_job
     SET status = 'VALIDATING', updated_at = clock_timestamp(), updated_by = $1
     WHERE company_id = $2 AND id = $3 AND status IN ('MAPPED', 'PARTIAL')
     RETURNING id`,
    [memberId, companyId, jobId]
  );
  if (transRes.rowCount === 0) {
    throw new HttpError(409, 'INVALID_STATE', '상태 전이에 실패했습니다');
  }

  const target = getTarget(job.target_type);
  const mapRes = await client.query(
    `SELECT source_column, target_field, transform FROM app.import_mapping WHERE company_id = $1 AND import_job_id = $2`,
    [companyId, jobId]
  );
  const mappings = mapRes.rows;

  const seenJobKeys = new Set<string>();
  if (isPartial) {
    const impKeysRes = await client.query(
      `SELECT source_key FROM app.import_row WHERE company_id = $1 AND import_job_id = $2 AND status = 'IMPORTED' AND source_key IS NOT NULL`,
      [companyId, jobId]
    );
    for (const r of impKeysRes.rows) {
      seenJobKeys.add(r.source_key);
    }
  }

  const rowsRes = await client.query(
    `SELECT id, row_no, raw_data, status
     FROM app.import_row
     WHERE company_id = $1 AND import_job_id = $2 ${isPartial ? "AND status = 'FAILED'" : ''}
     ORDER BY row_no ASC`,
    [companyId, jobId]
  );

  for (const row of rowsRes.rows) {
    const raw = row.raw_data as Record<string, string>;
    const normalized: Record<string, any> = {};
    const errors: string[] = [];

    for (const m of mappings) {
      let val = raw[m.source_column] ?? '';
      const tf = m.transform || {};
      if (typeof val === 'string') {
        if (tf.trim) val = val.trim();
        if (tf.upper) val = val.toUpperCase();
        if (tf.remove_hyphen) val = val.replace(/-/g, '');
      }
      normalized[m.target_field] = val;
    }

    for (const [fKey, fDef] of Object.entries(target.fields)) {
      const val = normalized[fKey];
      if (fDef.required && (val === undefined || val === null || String(val).trim() === '')) {
        errors.push('REQUIRED_FIELD_MISSING');
      }
      if (fDef.maxLength && typeof val === 'string' && val.length > fDef.maxLength) {
        errors.push('MAX_LENGTH_EXCEEDED');
      }
      if (fDef.pattern && typeof val === 'string' && !fDef.pattern.test(val)) {
        errors.push('PATTERN_MISMATCH');
      }
    }

    if (target.validateRow) {
      const extraErrors = await target.validateRow(client, companyId, normalized, raw);
      errors.push(...extraErrors);
    }

    const rawKey = normalized[target.sourceKeyField];
    const sourceKey = rawKey ? String(rawKey).trim() : null;
    let effectiveKey: string | null = null;

    if (sourceKey) {
      if (seenJobKeys.has(sourceKey)) {
        errors.push('DUPLICATE_SOURCE_KEY');
        effectiveKey = null;
      } else {
        seenJobKeys.add(sourceKey);
        let exists = false;
        if (target.type === 'party') {
          const ex = await client.query(
            `SELECT 1 FROM app.party WHERE company_id = $1 AND party_code = $2 LIMIT 1`,
            [companyId, sourceKey]
          );
          exists = (ex.rowCount ?? 0) > 0;
        } else if (target.type === 'item') {
          const ex = await client.query(
            `SELECT 1 FROM app.item WHERE company_id = $1 AND sku = $2 LIMIT 1`,
            [companyId, sourceKey]
          );
          exists = (ex.rowCount ?? 0) > 0;
        }
        if (exists) {
          errors.push('ALREADY_EXISTS');
        }
        effectiveKey = sourceKey;
      }
    }

    const rowStatus = errors.length === 0 ? 'VALID' : 'FAILED';
    if (rowStatus === 'FAILED' && errors.includes('DUPLICATE_SOURCE_KEY')) {
      effectiveKey = null;
    }

    await client.query(
      `UPDATE app.import_row
       SET source_key = $1, normalized_data = $2::jsonb, validation_errors = $3::jsonb,
           status = $4, updated_at = clock_timestamp(), updated_by = $5
       WHERE id = $6`,
      [effectiveKey, JSON.stringify(normalized), JSON.stringify(errors), rowStatus, memberId, row.id]
    );
  }

  const countsRes = await client.query(
    `SELECT
       count(*) filter (where status = 'VALID') as valid_cnt,
       count(*) filter (where status = 'FAILED') as failed_cnt,
       count(*) filter (where status = 'IMPORTED') as imported_cnt
     FROM app.import_row
     WHERE company_id = $1 AND import_job_id = $2`,
    [companyId, jobId]
  );
  const validRows = parseInt(countsRes.rows[0].valid_cnt, 10);
  const failedRows = parseInt(countsRes.rows[0].failed_cnt, 10);
  const importedRows = parseInt(countsRes.rows[0].imported_cnt, 10);

  let nextStatus: string;
  if (validRows > 0) {
    nextStatus = 'PREVIEW_READY';
  } else if (importedRows > 0) {
    nextStatus = 'PARTIAL';
  } else {
    nextStatus = 'FAILED';
  }

  await client.query(
    `UPDATE app.import_job
     SET status = $1, valid_rows = $2, failed_rows = $3,
         updated_at = clock_timestamp(), updated_by = $4
     WHERE company_id = $5 AND id = $6`,
    [nextStatus, validRows, failedRows, memberId, companyId, jobId]
  );

  return { valid_rows: validRows, failed_rows: failedRows };
}
