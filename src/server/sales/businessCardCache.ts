import type { PoolClient } from 'pg';

export async function findCachedBusinessCard(
  client: PoolClient,
  companyId: string,
  sha256: Buffer | null,
  selectedFields: string[]
): Promise<{ id: string; parsed_fields: Record<string, unknown> } | null> {
  if (!sha256) return null;

  const res = await client.query(
    `SELECT l.id, l.parsed_fields
     FROM app.ocr_extraction_log l
     JOIN app.file_object f ON f.id = l.file_object_id AND f.company_id = l.company_id
     WHERE l.company_id = $1
       AND l.source_type = 'BUSINESS_CARD'
       AND l.status = 'SUCCESS'
       AND l.cancelled_at IS NULL
       AND f.sha256 = $2
     ORDER BY l.created_at DESC
     LIMIT 1`,
    [companyId, sha256]
  );

  if (res.rowCount === 0) return null;
  const row = res.rows[0];
  const parsed = (row.parsed_fields && typeof row.parsed_fields === 'object' && !Array.isArray(row.parsed_fields))
    ? (row.parsed_fields as Record<string, unknown>)
    : {};

  for (const field of selectedFields) {
    if (!(field in parsed)) return null;
  }

  const filtered: Record<string, unknown> = {};
  for (const field of selectedFields) {
    filtered[field] = parsed[field];
  }

  return { id: row.id, parsed_fields: filtered };
}
