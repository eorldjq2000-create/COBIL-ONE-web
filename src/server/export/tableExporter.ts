import type { PoolClient } from 'pg';
import { Readable } from 'node:stream';
import JSZip from 'jszip';
import { formatCsvHeader, formatCsvRow } from './csvUtils';
import type { CompanyExportManifestTable } from './types';

const EXCLUDED_TABLES = new Set([
  'company_export_job',
  'data_export_job',
  'audit_event',
  'access_log',
  'impersonation_action',
  'request_context',
  'operator_audit_event',
]);

export async function getEligibleCompanyTables(client: PoolClient): Promise<string[]> {
  const res = await client.query(
    `SELECT DISTINCT table_name
     FROM information_schema.columns
     WHERE table_schema = 'app' AND column_name = 'company_id'
     ORDER BY table_name`
  );
  return res.rows.map((r: { table_name: string }) => r.table_name).filter((t: string) => !EXCLUDED_TABLES.has(t));
}

export async function getExcludedCompanyTables(client: PoolClient): Promise<string[]> {
  const res = await client.query(
    `SELECT t.table_name
     FROM information_schema.tables t
     WHERE t.table_schema = 'app'
       AND t.table_type = 'BASE TABLE'
       AND t.table_name NOT IN (
         SELECT column_tab.table_name
         FROM information_schema.columns column_tab
         WHERE column_tab.table_schema = 'app' AND column_tab.column_name = 'company_id'
       )
     ORDER BY t.table_name`
  );
  return res.rows.map((r: { table_name: string }) => r.table_name);
}

export interface DumpTablesOptions {
  pageSize?: number;
}

export async function dumpTablesToZip(
  client: PoolClient,
  companyId: string,
  targetTables: string[],
  options?: DumpTablesOptions
): Promise<{ zip: JSZip; manifestTables: CompanyExportManifestTable[]; totalRows: number }> {
  const redactionRes = await client.query('SELECT table_name, column_name FROM app.get_audit_redaction_registry()');
  const tableSensitiveMap = new Map<string, Set<string>>();
  for (const r of redactionRes.rows) {
    if (!tableSensitiveMap.has(r.table_name)) tableSensitiveMap.set(r.table_name, new Set());
    tableSensitiveMap.get(r.table_name)!.add(r.column_name);
  }
  const wildcardSensitive = tableSensitiveMap.get('*') || new Set<string>();

  const zip = new JSZip();
  const manifestTables: CompanyExportManifestTable[] = [];
  let totalRows = 0;
  const pageSize = options?.pageSize ?? 1000;

  for (const tableName of targetTables) {
    const colRes = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'app' AND table_name = $1 ORDER BY ordinal_position`,
      [tableName]
    );
    const columns = colRes.rows.map((r: { column_name: string }) => r.column_name);
    if (columns.length === 0) continue;

    const countRes = await client.query(
      `SELECT count(*)::int AS count FROM app.${tableName} WHERE company_id = $1`,
      [companyId]
    );
    const tableRowCount = countRes.rows[0].count;
    manifestTables.push({ name: tableName, rowCount: tableRowCount, filename: `${tableName}.csv` });
    totalRows += tableRowCount;

    const sensitiveCols = new Set<string>([...wildcardSensitive, ...(tableSensitiveMap.get(tableName) || [])]);
    const hasId = columns.includes('id');

    async function* generateTableCsvChunks(): AsyncGenerator<string, void, unknown> {
      yield formatCsvHeader(columns) + '\n';
      if (hasId) {
        let lastId: string | null = null;
        while (true) {
          const sql: string =
            lastId === null
              ? `SELECT * FROM app.${tableName} WHERE company_id = $1 ORDER BY id ASC LIMIT $2`
              : `SELECT * FROM app.${tableName} WHERE company_id = $1 AND id > $3 ORDER BY id ASC LIMIT $2`;
          const queryParams: unknown[] = lastId === null ? [companyId, pageSize] : [companyId, pageSize, lastId];
          const rowsRes = await client.query<Record<string, unknown>>(sql, queryParams);
          if (rowsRes.rows.length === 0) break;
          for (const row of rowsRes.rows) {
            yield formatCsvRow(row, columns, sensitiveCols) + '\n';
          }
          const lastRow = rowsRes.rows[rowsRes.rows.length - 1];
          lastId = String(lastRow.id);
          if (rowsRes.rows.length < pageSize) break;
        }
      } else {
        let offset = 0;
        while (true) {
          const rowsRes = await client.query<Record<string, unknown>>(
            `SELECT * FROM app.${tableName} WHERE company_id = $1 ORDER BY 1 ASC LIMIT $2 OFFSET $3`,
            [companyId, pageSize, offset]
          );
          if (rowsRes.rows.length === 0) break;
          for (const row of rowsRes.rows) {
            yield formatCsvRow(row, columns, sensitiveCols) + '\n';
          }
          if (rowsRes.rows.length < pageSize) break;
          offset += pageSize;
        }
      }
    }

    const stream = Readable.from(generateTableCsvChunks());
    zip.file(`${tableName}.csv`, stream, { binary: false });
  }

  return { zip, manifestTables, totalRows };
}
