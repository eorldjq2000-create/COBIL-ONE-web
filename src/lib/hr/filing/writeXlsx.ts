import ExcelJS from 'exceljs';
import type { FilingFormDef } from './forms/types';

export interface WriteXlsxOptions {
  unverifiedBanner?: boolean;
}

const UNVERIFIED_BANNER_TEXT = '참고용 — 공식 서식 확인 전';

/**
 * 4대보험·원천세 신고 엑셀(xlsx) 파일 생성기
 * - 모든 데이터 칸을 문자열 셀(numFmt = '@')로 저장하여 수식 실행 차단
 * - unverifiedBanner 옵션 또는 서식 미검증 시 첫 행에 안내 문구 삽입
 */
export async function writeFilingXlsx(
  form: FilingFormDef,
  rows: Array<Record<string, unknown>>,
  options?: WriteXlsxOptions
): Promise<Buffer> {
  if (form.output.type !== 'xlsx') {
    throw new Error('FORM_NOT_XLSX');
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(form.output.sheetName);

  const showBanner = options?.unverifiedBanner ?? !form.verified;

  if (showBanner) {
    const bannerRow = worksheet.addRow([]);
    const bannerCell = bannerRow.getCell(1);
    bannerCell.value = UNVERIFIED_BANNER_TEXT;
    bannerCell.numFmt = '@';
  }

  const headerRow = worksheet.addRow([]);
  for (let c = 0; c < form.columns.length; c++) {
    const headerCell = headerRow.getCell(c + 1);
    headerCell.value = form.columns[c].header;
    headerCell.numFmt = '@';
  }

  for (const row of rows) {
    const dataRow = worksheet.addRow([]);
    for (let c = 0; c < form.columns.length; c++) {
      const col = form.columns[c];
      const rawVal = row[col.key];
      const cell = dataRow.getCell(c + 1);
      cell.value = rawVal == null ? '' : String(rawVal);
      cell.numFmt = '@';
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
