/**
 * Excel / Spreadsheet Clipboard TSV/CSV Text Parser
 * 엑셀 또는 구글 스프레드시트에서 복사한 데이터를 그리드 객체로 변환
 */

export interface ColumnMapping<T> {
  key: keyof T;
  label: string;
  type?: 'string' | 'number' | 'boolean' | 'date';
  required?: boolean;
  defaultValue?: unknown;
}

export interface ParseResult<T> {
  success: boolean;
  data: Partial<T>[];
  totalRows: number;
  validRows: number;
  errors: { row: number; column: string; message: string }[];
}

export function parseClipboardText<T extends object>(
  clipboardText: string,
  columnMappings: ColumnMapping<T>[]
): ParseResult<T> {
  if (!clipboardText || typeof clipboardText !== 'string') {
    return { success: false, data: [], totalRows: 0, validRows: 0, errors: [] };
  }

  // 줄바꿈 정규화 (\r\n -> \n)
  const lines = clipboardText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return { success: true, data: [], totalRows: 0, validRows: 0, errors: [] };
  }

  const resultData: Partial<T>[] = [];
  const errors: { row: number; column: string; message: string }[] = [];

  lines.forEach((line, rowIndex) => {
    // 탭(\t) 구분자 우선, 없으면 콤마(,) 분리
    const rawCells = line.includes('\t')
      ? line.split('\t')
      : line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));

    const rowObj: Partial<T> = {};
    let rowHasError = false;

    columnMappings.forEach((mapping, colIndex) => {
      const rawVal = rawCells[colIndex]?.trim() ?? '';

      if (mapping.required && (!rawVal || rawVal.length === 0)) {
        errors.push({
          row: rowIndex + 1,
          column: mapping.label,
          message: '필수 입력 항목입니다.',
        });
        rowHasError = true;
        return;
      }

      if (!rawVal && mapping.defaultValue !== undefined) {
        rowObj[mapping.key] = mapping.defaultValue as T[keyof T];
        return;
      }

      if (mapping.type === 'number') {
        const cleaned = rawVal.replace(/[^0-9.-]+/g, '');
        const num = Number(cleaned);
        if (rawVal && isNaN(num)) {
          errors.push({
            row: rowIndex + 1,
            column: mapping.label,
            message: '올바른 숫자 형식이 아닙니다.',
          });
          rowHasError = true;
        } else {
          rowObj[mapping.key] = (isNaN(num) ? 0 : num) as T[keyof T];
        }
      } else if (mapping.type === 'boolean') {
        const lower = rawVal.toLowerCase();
        rowObj[mapping.key] = (lower === 'true' || lower === 'y' || lower === '예' || lower === '1') as T[keyof T];
      } else {
        rowObj[mapping.key] = rawVal as T[keyof T];
      }
    });

    if (!rowHasError) {
      resultData.push(rowObj);
    }
  });

  return {
    success: errors.length === 0,
    data: resultData,
    totalRows: lines.length,
    validRows: resultData.length,
    errors,
  };
}
