export const SENSITIVE_COLUMN_REGEX =
  /(^encrypted_|_encrypted$|_ciphertext$|_hmac$|_hash$|secret|password|token|private_key|api_key|account_no|account_number|resident|rrn)/i;

export function isColumnSensitive(columnName: string, registeredSensitiveCols: Set<string>): boolean {
  if (registeredSensitiveCols.has(columnName)) return true;
  return SENSITIVE_COLUMN_REGEX.test(columnName);
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str: string;
  if (value instanceof Date) {
    str = value.toISOString();
  } else if (typeof value === 'object') {
    str = JSON.stringify(value);
  } else {
    str = String(value);
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvHeader(columns: string[]): string {
  return columns.map(escapeCsvCell).join(',');
}

export function formatCsvRow(
  row: Record<string, unknown>,
  columns: string[],
  registeredSensitiveCols: Set<string>
): string {
  return columns
    .map((col) => {
      const val = row[col];
      if (val === null || val === undefined) return '';
      if (isColumnSensitive(col, registeredSensitiveCols)) {
        return '[REDACTED]';
      }
      return escapeCsvCell(val);
    })
    .join(',');
}

export function nowKstIso(date: Date = new Date()): string {
  const kstOffsetMs = 9 * 60 * 60 * 1000;
  const kstDate = new Date(date.getTime() + kstOffsetMs);
  const iso = kstDate.toISOString();
  return iso.replace('Z', '+09:00');
}
