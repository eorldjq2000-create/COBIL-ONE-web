import { toast } from 'sonner';
import { logPiiDownload } from '@/lib/audit/accessBeacon';
import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import type { InsuranceStatus, InsuranceEvent } from '@/lib/hr/insurance/types';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';
import { buildFilingRows, type AcquireFilingRow, type LoseFilingRow } from '@/lib/hr/insurance/filingRows.logic';
import { generateFilingCsv } from '@/lib/hr/insurance/filingCsv.logic';
import { generateFilingPrintHtml } from '@/lib/hr/insurance/filingPrint.logic';

export async function exportFilingCsvHelper(
  events: InsuranceEvent[],
  statuses: InsuranceStatus[],
  profile: HrFilingProfile | null,
  selectedMonth: string
): Promise<boolean> {
  if (!profile) {
    toast.error('사업장 정보가 누락되어 CSV를 내보낼 수 없습니다.');
    return false;
  }
  const targetUids = events.map((e) => e.uid).slice(0, 50);
  if (!(await (logPiiDownload as any)('dl.insurance', { count: events.length, ids: targetUids }))) {
    return false;
  }
  try {
    const rows = buildFilingRows({ events, statuses, profile });
    const csv = generateFilingCsv(rows, profile);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `4대보험_신고초안_${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV 파일이 다운로드되었습니다.');
    return true;
  } catch (err: any) {
    toast.error(err.message || 'CSV 생성 중 오류가 발생했습니다.');
    return false;
  }
}

export async function exportFilingExcelHelper(
  events: InsuranceEvent[],
  statuses: InsuranceStatus[],
  profile: HrFilingProfile | null,
  selectedMonth: string
): Promise<boolean> {
  if (!profile) {
    toast.error('사업장 정보가 누락되어 엑셀을 내보낼 수 없습니다.');
    return false;
  }
  const targetUids = events.map((e) => e.uid).slice(0, 50);
  if (!(await (logPiiDownload as any)('dl.insurance', { count: events.length, ids: targetUids }))) {
    return false;
  }
  try {
    const rows = buildFilingRows({ events, statuses, profile });
    const ExcelJS = await loadExcelJsEngine('excel-load-insurance');
    const wb = new ExcelJS.Workbook();
    const acqWs = wb.addWorksheet('취득신고');
    acqWs.addRow(['성명', '주민등록번호', '취득일', '보수월액', '국민연금', '건강보험', '고용보험', '산재보험', '취득사유코드']);
    const acqRows = rows.filter((r): r is AcquireFilingRow => r.type === 'ACQUIRE');
    for (const r of acqRows) {
      acqWs.addRow([r.성명, '', r.취득일, r.보수월액 ?? '', r.국민연금, r.건강보험, r.고용보험, r.산재보험, r.사유코드]);
    }
    const loseWs = wb.addWorksheet('상실신고');
    loseWs.addRow(['성명', '주민등록번호', '상실일', '상실사유코드']);
    const loseRows = rows.filter((r): r is LoseFilingRow => r.type === 'LOSE');
    for (const r of loseRows) {
      loseWs.addRow([r.성명, '', r.상실일, r.상실사유코드]);
    }
    await downloadWorkbook(wb, `4대보험_신고초안_${selectedMonth}.xlsx`);
    toast.success('엑셀 파일이 다운로드되었습니다.');
    return true;
  } catch (err: any) {
    toast.error(err.message || '엑셀 생성 중 오류가 발생했습니다.');
    return false;
  }
}

export function printFilingHelper(
  events: InsuranceEvent[],
  statuses: InsuranceStatus[],
  profile: HrFilingProfile | null
): void {
  if (!profile) {
    toast.error('사업장 정보가 누락되어 인쇄할 수 없습니다.');
    return;
  }
  try {
    const rows = buildFilingRows({ events, statuses, profile });
    const html = generateFilingPrintHtml({ rows, profile });
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(html);
      w.document.close();
      w.print();
    }
  } catch (err: any) {
    toast.error(err.message || '인쇄 페이지 생성 중 오류가 발생했습니다.');
  }
}
