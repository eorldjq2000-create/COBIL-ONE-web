import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { safeCell } from '@/lib/excel/safeCell';
import type { QmsReportData } from '@/lib/qms/qmsReport';

export interface QmsReportExcelInput extends QmsReportData {
  from: string;
  to: string;
  truncated?: boolean;
  truncatedCollections?: string[];
}

export async function exportQmsReportExcel(report: QmsReportExcelInput): Promise<void> {
  const ExcelJS = await loadExcelJsEngine('qms-report-excel');
  if (!ExcelJS) return;

  const workbook = new ExcelJS.Workbook();

  // 1. 요약 시트
  const summarySheet = workbook.addWorksheet('요약');
  summarySheet.addRow(['항목', '값']);
  summarySheet.addRow(['조회 시작일', safeCell(report.from)]);
  summarySheet.addRow(['조회 종료일', safeCell(report.to)]);
  summarySheet.addRow(['총 검사 건수', report.inspections.total]);
  summarySheet.addRow(['합격 건수', report.inspections.pass]);
  summarySheet.addRow(['불합격 건수', report.inspections.fail]);
  summarySheet.addRow(['검사 합격률(%)', report.inspections.passRate !== null ? report.inspections.passRate : '-']);
  summarySheet.addRow(['부적합(NCR) 미종결 건수', report.ncr.open]);
  summarySheet.addRow(['시정조치(CAPA) 미종결 건수', report.capa.open]);
  summarySheet.addRow(['시정조치(CAPA) 효과성 검증 건수', report.capa.verified]);
  summarySheet.addRow(['데이터 초과 여부(2,000건 제한)', report.truncated ? '초과됨 (일부 생략)' : '정상']);

  // 2. 월별 검사 시트
  const monthSheet = workbook.addWorksheet('월별 검사');
  monthSheet.addRow(['월', '총 검사 건수', '불합격 건수', '불량 수량']);
  for (const m of report.inspections.byMonth) {
    monthSheet.addRow([safeCell(m.month), m.total, m.fail, m.defects]);
  }

  // 3. 검사 유형 시트
  const typeSheet = workbook.addWorksheet('검사 유형');
  typeSheet.addRow(['검사 유형', '총 검사 건수', '불합격 건수']);
  for (const [tName, tData] of Object.entries(report.inspections.byType)) {
    typeSheet.addRow([safeCell(tName), tData.total, tData.fail]);
  }

  // 4. NCR 단계 시트
  const ncrSheet = workbook.addWorksheet('NCR 단계');
  ncrSheet.addRow(['단계', '건수']);
  for (const [stage, count] of Object.entries(report.ncr.byStage)) {
    ncrSheet.addRow([safeCell(stage), count]);
  }

  // 5. CAPA 단계 시트
  const capaSheet = workbook.addWorksheet('CAPA 단계');
  capaSheet.addRow(['단계', '건수']);
  for (const [stage, count] of Object.entries(report.capa.byStage)) {
    capaSheet.addRow([safeCell(stage), count]);
  }

  const filename = `품질보고서_${report.from}_${report.to}.xlsx`;
  await downloadWorkbook(workbook, filename);
}
