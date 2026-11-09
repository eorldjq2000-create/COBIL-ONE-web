import type { PoolClient } from 'pg';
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

export async function dumpTablesToZip(
  client: PoolClient,
  companyId: string,
  targetTables: string[]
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

  for (const tableName of targetTables) {
    const colRes = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'app' AND table_name = $1 ORDER BY ordinal_position`,
      [tableName]
    );
    const columns = colRes.rows.map((r: { column_name: string }) => r.column_name);
    if (columns.length === 0) continue;

    const sensitiveCols = new Set<string>([...wildcardSensitive, ...(tableSensitiveMap.get(tableName) || [])]);
    const csvLines: string[] = [formatCsvHeader(columns)];
    let tableRowCount = 0;
    const pageSize = 1000;
    let offset = 0;

    while (true) {
      const rowsRes = await client.query(
        `SELECT * FROM app.${tableName} WHERE company_id = $1 LIMIT $2 OFFSET $3`,
        [companyId, pageSize, offset]
      );
      for (const row of rowsRes.rows) {
        csvLines.push(formatCsvRow(row, columns, sensitiveCols));
        tableRowCount++;
      }
      if (rowsRes.rows.length < pageSize) break;
      offset += pageSize;
    }

    zip.file(`${tableName}.csv`, csvLines.join('\n'));
    manifestTables.push({ name: tableName, rowCount: tableRowCount, filename: `${tableName}.csv` });
    totalRows += tableRowCount;
  }

  return { zip, manifestTables, totalRows };
}
