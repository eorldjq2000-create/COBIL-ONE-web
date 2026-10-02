import type { Worksheet, CellValue } from 'exceljs';

export interface WorksheetToJsonOptions {
  /** Header row number (1-indexed). Defaults to 1 */
  headerRowIndex?: number;
  /** Whether to include empty rows (all values undefined/null/empty). Defaults to false */
  includeEmptyRows?: boolean;
  /** Whether to convert Date objects to ISO string (YYYY-MM-DD). Defaults to false */
  formatDateToString?: boolean;
  /** Whether to attach original 1-based row number as __row. Defaults to false */
  withRowNumber?: boolean;
}

/**
 * Extracts a clean JS value from an ExcelJS CellValue.
 * Handles primitives, Date, rich text, formulas, hyperlinks, and errors.
 */
export function extractCellValue(value: CellValue): any {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === 'object') {
    // Date instance
    if (value instanceof Date) {
      return value;
    }

    // Formula result object: { formula: string, result?: CellValue }
    if ('result' in value && value.result !== undefined) {
      return extractCellValue(value.result as CellValue);
    }

    // Rich text object: { richText: Array<{ text: string }> }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((chunk) => chunk.text || '').join('');
    }

    // Hyperlink object: { text?: string, hyperlink: string }
    if ('hyperlink' in value && typeof value.hyperlink === 'string') {
      return value.text || value.hyperlink;
    }

    // Error object: { error: string }
    if ('error' in value) {
      return undefined;
    }

    // Generic object with text property
    if ('text' in value && typeof (value as any).text === 'string') {
      return (value as any).text;
    }
  }

  return value;
}

/**
 * Converts an ExcelJS Worksheet to an array of objects mapped by header names,
 * equivalent to SheetJS XLSX.utils.sheet_to_json(worksheet).
 *
 * @param worksheet ExcelJS Worksheet object
 * @param options Optional parsing configuration
 * @returns Array of mapped row objects
 */
export function worksheetToJson<T = Record<string, any>>(
  worksheet: Worksheet,
  options: WorksheetToJsonOptions = {}
): T[] {
  if (!worksheet || !worksheet.rowCount) {
    return [];
  }

  const {
    headerRowIndex = 1,
    includeEmptyRows = false,
    formatDateToString = false,
    withRowNumber = false,
  } = options;

  const headerRow = worksheet.getRow(headerRowIndex);
  if (!headerRow || !headerRow.cellCount) {
    return [];
  }

  // Map column number (1-based) to header string
  const headers = new Map<number, string>();
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const rawVal = extractCellValue(cell.value);
    if (rawVal !== undefined && rawVal !== null) {
      const headerName = String(rawVal).trim();
      if (headerName.length > 0) {
        headers.set(colNumber, headerName);
      }
    }
  });

  if (headers.size === 0) {
    return [];
  }

  const results: T[] = [];
  const totalRowCount = worksheet.rowCount;

  for (let r = headerRowIndex + 1; r <= totalRowCount; r++) {
    const row = worksheet.getRow(r);
    const rowData: Record<string, any> = {};
    let hasData = false;

    for (const [colNumber, headerKey] of headers.entries()) {
      const cell = row.getCell(colNumber);
      let cellVal = extractCellValue(cell.value);

      if (cellVal !== undefined && cellVal !== null && cellVal !== '') {
        if (formatDateToString && cellVal instanceof Date) {
          cellVal = cellVal.toISOString().split('T')[0];
        }
        rowData[headerKey] = cellVal;
        hasData = true;
      }
    }

    if (hasData || includeEmptyRows) {
      if (withRowNumber) {
        rowData.__row = r;
      }
      results.push(rowData as T);
    }
  }

  return results;
}
