import { ParseError } from './errors';

export function parseCsv(bytes: Uint8Array): {
  columns: string[];
  rows: Record<string, string>[];
} {
  if (bytes.byteLength > 20 * 1024 * 1024) {
    throw new ParseError('FILE_TOO_LARGE');
  }

  // BOM 제거 (0xEF, 0xBB, 0xBF)
  let cleanBytes = bytes;
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    cleanBytes = bytes.subarray(3);
  }

  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  try {
    text = decoder.decode(cleanBytes);
  } catch {
    throw new ParseError('ENCODING_UNSUPPORTED');
  }

  const rawRows = tokenizeCsv(text);
  if (rawRows.length === 0) {
    return { columns: [], rows: [] };
  }

  const headerRow = rawRows[0];
  const columns = headerRow.map((c) => c.trim());

  // 중복 열 검사
  const seenCols = new Set<string>();
  for (const col of columns) {
    if (seenCols.has(col)) {
      throw new ParseError('DUPLICATE_COLUMN');
    }
    seenCols.add(col);
  }

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < rawRows.length; i++) {
    const rawCells = rawRows[i];
    // 빈 행 건너뜀 (모든 셀이 공백)
    const isEmpty = rawCells.every((cell) => cell.trim() === '');
    if (isEmpty) continue;

    const rowObj: Record<string, string> = {};
    for (let c = 0; c < columns.length; c++) {
      rowObj[columns[c]] = rawCells[c] ?? '';
    }
    rows.push(rowObj);

    if (rows.length > 50000) {
      throw new ParseError('TOO_MANY_ROWS');
    }
  }

  return { columns, rows };
}

function tokenizeCsv(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (insideQuotes) {
      if (char === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          currentField += '"';
          i++; // skip escaped quote
        } else {
          insideQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        insideQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (char === '\r') {
        if (i + 1 < text.length && text[i + 1] === '\n') {
          i++; // consume LF
        }
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else if (char === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}
