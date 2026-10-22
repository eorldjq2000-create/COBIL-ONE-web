import ExcelJS from 'exceljs';
import { extractCellValue } from '@/lib/excel/exceljsRead';
import type { BillRow } from './freightMatch';

const TRACKING_KEYWORDS = ['운송장번호', '송장번호', '운송장', '송장'] as const;
const AMOUNT_KEYWORDS = ['청구금액', '청구운임', '운임', '금액', '청구'] as const;

export type ParseBillWorkbookResult =
  | { ok: true; rows: BillRow[]; headerRow: number }
  | {
      ok: false;
      code: 'INVALID_FILE' | 'NO_SHEET' | 'HEADER_NOT_FOUND' | 'TOO_MANY_ROWS';
      headers?: string[];
    };

function findFirstNonEmptyHeaders(
  sheet: ExcelJS.Worksheet,
  maxRow: number
): string[] {
  for (let r = 1; r <= maxRow; r++) {
    const row = sheet.getRow(r);
    const cells: string[] = [];
    row.eachCell({ includeEmpty: false }, (cell) => {
      const val = extractCellValue(cell.value);
      if (val !== null && val !== undefined) {
        const s = String(val).trim();
        if (s.length > 0) {
          cells.push(s.slice(0, 50));
        }
      }
    });
    if (cells.length > 0) {
      return cells.slice(0, 50);
    }
  }
  return [];
}

export async function parseBillWorkbook(buffer: Buffer): Promise<ParseBillWorkbookResult> {
  if (!buffer || buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    return { ok: false, code: 'INVALID_FILE' };
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  } catch {
    return { ok: false, code: 'INVALID_FILE' };
  }

  if (!workbook.worksheets || workbook.worksheets.length === 0) {
    return { ok: false, code: 'NO_SHEET' };
  }

  const sheet = workbook.worksheets[0];
  const maxScanRow = Math.min(sheet.rowCount || 30, 30);

  let headerRow = -1;
  let trackingCol = -1;
  let amountCol = -1;

  for (let r = 1; r <= maxScanRow; r++) {
    const row = sheet.getRow(r);
    const colTexts: Array<{ col: number; textNoSpace: string }> = [];

    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const val = extractCellValue(cell.value);
      if (val !== null && val !== undefined) {
        const textNoSpace = String(val).replace(/\s+/g, '');
        if (textNoSpace.length > 0) {
          colTexts.push({ col: colNumber, textNoSpace });
        }
      }
    });

    colTexts.sort((a, b) => a.col - b.col);

    let foundTrackingCol = -1;
    for (const kw of TRACKING_KEYWORDS) {
      const candidate = colTexts.find((c) => c.textNoSpace.includes(kw));
      if (candidate) {
        foundTrackingCol = candidate.col;
        break;
      }
    }

    if (foundTrackingCol === -1) {
      continue;
    }

    let foundAmountCol = -1;
    for (const kw of AMOUNT_KEYWORDS) {
      const candidate = colTexts.find(
        (c) => c.col !== foundTrackingCol && c.textNoSpace.includes(kw)
      );
      if (candidate) {
        foundAmountCol = candidate.col;
        break;
      }
    }

    if (foundAmountCol !== -1) {
      headerRow = r;
      trackingCol = foundTrackingCol;
      amountCol = foundAmountCol;
      break;
    }
  }

  if (headerRow === -1 || trackingCol === -1 || amountCol === -1) {
    const headers = findFirstNonEmptyHeaders(sheet, maxScanRow);
    return { ok: false, code: 'HEADER_NOT_FOUND', headers };
  }

  const rows: BillRow[] = [];
  const totalRows = sheet.rowCount || 0;

  for (let r = headerRow + 1; r <= totalRows; r++) {
    const row = sheet.getRow(r);
    const trackingCell = row.getCell(trackingCol);
    const amountCell = row.getCell(amountCol);

    const trackingRaw = extractCellValue(trackingCell.value);
    const amountRaw = extractCellValue(amountCell.value);

    const isTrackingEmpty =
      trackingRaw === undefined ||
      trackingRaw === null ||
      (typeof trackingRaw === 'string' && trackingRaw.trim() === '');
    const isAmountEmpty =
      amountRaw === undefined ||
      amountRaw === null ||
      (typeof amountRaw === 'string' && amountRaw.trim() === '');

    if (isTrackingEmpty && isAmountEmpty) {
      continue;
    }

    if (rows.length >= 5000) {
      return { ok: false, code: 'TOO_MANY_ROWS' };
    }

    rows.push({
      row: r,
      trackingRaw,
      amountRaw,
    });
  }

  return { ok: true, rows, headerRow };
}
