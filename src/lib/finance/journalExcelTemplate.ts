import ExcelJS from 'exceljs';

export const JOURNAL_TEMPLATE_COLUMNS = [
  { header: '날짜', key: 'date', width: 14 },
  { header: '전표번호', key: 'voucher_no', width: 12 },
  { header: '적요', key: 'description', width: 25 },
  { header: '계정코드', key: 'account_code', width: 12 },
  { header: '계정과목', key: 'account_name', width: 16 },
  { header: '차변', key: 'debit', width: 14 },
  { header: '대변', key: 'credit', width: 14 },
  { header: '거래처', key: 'client_name', width: 18 },
];

export async function createJournalExcelTemplateWorkbook(): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'COBIL-ONE';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('전표_업로드_양식');

  worksheet.columns = JOURNAL_TEMPLATE_COLUMNS;

  // 헤더 스타일링
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FF1F2937' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF3F4F6' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 24;

  // 예시 2행: 한 전표 차변 830 (소모품비 30,000) / 대변 103 (보통예금 30,000)
  const today = new Date().toISOString().slice(0, 10);
  worksheet.addRow({
    date: today,
    voucher_no: '1',
    description: '사무용 소모품 구입',
    account_code: '830',
    account_name: '소모품비',
    debit: 30000,
    credit: 0,
    client_name: '(주)오피스문구',
  });

  worksheet.addRow({
    date: today,
    voucher_no: '1',
    description: '사무용 소모품 구입',
    account_code: '103',
    account_name: '보통예금',
    debit: 0,
    credit: 30000,
    client_name: '신한은행',
  });

  // 데이터 행 서식
  for (let r = 2; r <= 3; r++) {
    const row = worksheet.getRow(r);
    row.height = 20;
    row.alignment = { vertical: 'middle' };
    row.getCell('debit').numFmt = '#,##0';
    row.getCell('credit').numFmt = '#,##0';
  }

  return workbook;
}

export async function downloadJournalExcelTemplate(fileName = '전표_업로드_서식.xlsx'): Promise<void> {
  const workbook = await createJournalExcelTemplateWorkbook();
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  if (typeof window !== 'undefined') {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }
}
