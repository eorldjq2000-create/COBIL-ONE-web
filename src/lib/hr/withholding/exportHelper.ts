import ExcelJS from 'exceljs';
import { WithholdingSummary } from './types';

export async function generateWithholdingExcel(summary: WithholdingSummary): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'COBIL-ONE';
  workbook.created = new Date();

  // 1. 신고 집계표 시트
  const sheet = workbook.addWorksheet(`원천징수신고_${summary.year_month}`);

  sheet.columns = [
    { header: '서식코드', key: 'code', width: 12 },
    { header: '소득구분', key: 'name', width: 24 },
    { header: '구분분류', key: 'category', width: 14 },
    { header: '인원(명)', key: 'people', width: 12 },
    { header: '총지급액(원)', key: 'total_paid', width: 18 },
    { header: '소득세(원)', key: 'income_tax', width: 16 },
    { header: '지방소득세(원)', key: 'local_tax', width: 16 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  for (const r of summary.rows) {
    sheet.addRow({
      code: r.code,
      name: r.name,
      category: r.category,
      people: r.people,
      total_paid: r.total_paid,
      income_tax: r.income_tax,
      local_tax: r.local_tax,
    });
  }

  // 합계행
  const totalRow = sheet.addRow({
    code: summary.total.code,
    name: summary.total.name,
    category: summary.total.category,
    people: summary.total.people,
    total_paid: summary.total.total_paid,
    income_tax: summary.total.income_tax,
    local_tax: summary.total.local_tax,
  });
  totalRow.font = { bold: true };

  // 2. 소득자별 세부 내역 시트
  const detailSheet = workbook.addWorksheet(`소득자명세_${summary.year_month}`);
  detailSheet.columns = [
    { header: '신고코드', key: 'code', width: 12 },
    { header: '성명', key: 'employee_name', width: 16 },
    { header: '총지급액(원)', key: 'gross_paid', width: 16 },
    { header: '소득세(원)', key: 'income_tax', width: 14 },
    { header: '지방소득세(원)', key: 'local_tax', width: 14 },
    { header: '소득유형', key: 'tax_type', width: 16 },
    { header: '지급일', key: 'payday', width: 14 },
  ];

  const detailHeader = detailSheet.getRow(1);
  detailHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  detailHeader.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF334155' },
  };

  for (const r of summary.rows) {
    if (r.details && r.details.length > 0) {
      for (const d of r.details) {
        detailSheet.addRow({
          code: r.code,
          employee_name: d.employee_name,
          gross_paid: d.gross_paid,
          income_tax: d.income_tax,
          local_tax: d.local_tax,
          tax_type: d.tax_type || '-',
          payday: d.payday || '-',
        });
      }
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function generateWithholdingCsv(summary: WithholdingSummary): string {
  const lines: string[] = [];
  lines.push('서식코드,소득구분,구분분류,인원,총지급액(원),소득세(원),지방소득세(원)');

  for (const r of summary.rows) {
    lines.push(`"${r.code}","${r.name}","${r.category}",${r.people},${r.total_paid},${r.income_tax},${r.local_tax}`);
  }

  lines.push(`"${summary.total.code}","${summary.total.name}","${summary.total.category}",${summary.total.people},${summary.total.total_paid},${summary.total.income_tax},${summary.total.local_tax}`);

  return lines.join('\n');
}
