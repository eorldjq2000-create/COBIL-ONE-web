import { parseCsv } from './csv';
import { parseXlsx } from './xlsx';
import { ParseError } from './errors';

export async function parseTable(
  bytes: Uint8Array,
  mime: 'text/csv' | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
): Promise<{ columns: string[]; rows: Record<string, string>[] }> {
  if (mime === 'text/csv') {
    return parseCsv(bytes);
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return await parseXlsx(bytes);
  }
  throw new ParseError('UNSUPPORTED_MIME_TYPE', `지원하지 않는 파일 형식입니다: ${mime}`);
}
