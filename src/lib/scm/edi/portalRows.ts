import { ediSafeCell } from './ediSafeCell';

export interface PortalColumnInput {
  header: string;
  source: string;
}

export type PortalRowCell = string | number;

export type PortalRowsResult = PortalRowCell[][] & {
  headers: string[];
  rows: PortalRowCell[][];
  csv: string;
  csvLines: string[];
};

export function escapeCsvCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  const str = String(cell);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function portalRows(
  doc: any,
  columns: Array<PortalColumnInput | string>
): PortalRowsResult {
  const normCols: PortalColumnInput[] = columns.map((c) =>
    typeof c === 'string' ? { header: c, source: c } : { header: c.header, source: c.source }
  );
  const headers = normCols.map((c) => c.header);

  let rawLines: any[] = [];
  if (Array.isArray(doc)) {
    rawLines = doc;
  } else if (doc && Array.isArray(doc.lines)) {
    rawLines = doc.lines;
  } else if (doc?.parsed && Array.isArray(doc.parsed.lines)) {
    rawLines = doc.parsed.lines;
  } else if (doc && Array.isArray(doc.items)) {
    rawLines = doc.items;
  } else if (doc && typeof doc === 'object') {
    rawLines = [doc];
  }

  const rows: PortalRowCell[][] = rawLines.map((line) => {
    return normCols.map((col) => {
      let rawVal: any;
      if (line && line[col.source] !== undefined) {
        rawVal = line[col.source];
      } else if (doc && doc[col.source] !== undefined) {
        rawVal = doc[col.source];
      } else if (doc?.parsed && doc.parsed[col.source] !== undefined) {
        rawVal = doc.parsed[col.source];
      } else {
        rawVal = '';
      }

      if (rawVal === null || rawVal === undefined) {
        rawVal = '';
      }

      const safe = ediSafeCell(rawVal);
      return typeof safe === 'number' ? safe : String(safe);
    });
  });

  const headerCsv = headers.map(escapeCsvCell).join(',');
  const rowCsvLines = rows.map((r) => r.map(escapeCsvCell).join(','));
  const csvLines = [headerCsv, ...rowCsvLines];
  const csv = csvLines.join('\r\n');

  const result = rows as PortalRowsResult;
  result.headers = headers;
  result.rows = rows;
  result.csv = csv;
  result.csvLines = csvLines;

  return result;
}
