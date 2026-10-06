import { useCallback } from 'react';
import { toast } from 'sonner';
import { computeTaxablePay, nonTaxable } from '@/lib/payroll/incomeTax';
import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { logPiiDownload } from '@/lib/audit/accessBeacon';

export interface WithholdingRow {
  name: string;
  taxablePay: number;
  nonTaxablePay: number;
  incomeTax: number;
  localTax: number;
  pension: number;
  health: number;
  longTermCare: number;
  employment: number;
  netPay: number;
}

export function computeWithholdingRow(payroll: Record<string, unknown>): WithholdingRow {
  const name = String(payroll.employee_name || payroll.name || '직원');
  const taxablePay = computeTaxablePay(payroll);
  const nonTaxablePay = nonTaxable(payroll).totalNonTaxable;
  const incomeTax = Math.floor(Number(payroll.income_tax) || 0);
  const localTax = Math.floor(Number(payroll.local_tax) || 0);
  const pension = Math.floor(Number(payroll.pension) || 0);
  const health = Math.floor(Number(payroll.health) || 0);
  const longTermCare = Math.floor(Number(payroll.long_term_care) || 0);
  const employment = Math.floor(Number(payroll.employment) || 0);
  const netPay = Math.floor(Number(payroll.net_pay) || 0);

  return {
    name,
    taxablePay,
    nonTaxablePay,
    incomeTax,
    localTax,
    pension,
    health,
    longTermCare,
    employment,
    netPay,
  };
}

export function computeWithholdingSummary(rows: WithholdingRow[]): WithholdingRow {
  return rows.reduce(
    (acc, row) => ({
      name: '합계',
      taxablePay: acc.taxablePay + row.taxablePay,
      nonTaxablePay: acc.nonTaxablePay + row.nonTaxablePay,
      incomeTax: acc.incomeTax + row.incomeTax,
      localTax: acc.localTax + row.localTax,
      pension: acc.pension + row.pension,
      health: acc.health + row.health,
      longTermCare: acc.longTermCare + row.longTermCare,
      employment: acc.employment + row.employment,
      netPay: acc.netPay + row.netPay,
    }),
    {
      name: '합계',
      taxablePay: 0,
      nonTaxablePay: 0,
      incomeTax: 0,
      localTax: 0,
      pension: 0,
      health: 0,
      longTermCare: 0,
      employment: 0,
      netPay: 0,
    }
  );
}

export function useWithholdingExport() {
  const exportWithholdingExcel = useCallback(
    async (payrolls: Array<Record<string, unknown>>, month: string) => {
      try {
        if (!payrolls || payrolls.length === 0) {
          toast.error('내보낼 급여 데이터가 없습니다.');
          return;
        }

        const filtered = payrolls.filter((p) => !p.month || p.month === month);
        const targetList = filtered.length > 0 ? filtered : payrolls;

        const rows = targetList.map(computeWithholdingRow);
        const summary = computeWithholdingSummary(rows);

        const header = [
          '이름',
          '과세 급여',
          '비과세',
          '소득세',
          '지방소득세',
          '국민연금',
          '건강보험',
          '장기요양',
          '고용보험',
          '실지급',
        ];

        const sheetData: Array<Array<string | number>> = [
          header,
          ...rows.map((r) => [
            r.name,
            r.taxablePay,
            r.nonTaxablePay,
            r.incomeTax,
            r.localTax,
            r.pension,
            r.health,
            r.longTermCare,
            r.employment,
            r.netPay,
          ]),
          [
            summary.name,
            summary.taxablePay,
            summary.nonTaxablePay,
            summary.incomeTax,
            summary.localTax,
            summary.pension,
            summary.health,
            summary.longTermCare,
            summary.employment,
            summary.netPay,
          ],
        ];

        const targetUids = targetList.map((p) => (p.employee_uid || p.uid) as string).filter(Boolean).slice(0, 50);
        if (!(await logPiiDownload('dl.withholding', { ids: targetUids, count: targetList.length }))) return;

        const ExcelJS = await loadExcelJsEngine('excel-load-withholding');
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('원천징수 집계');
        worksheet.addRows(sheetData);

        await downloadWorkbook(workbook, `원천징수집계_${month}.xlsx`);
        toast.success('원천징수 집계 엑셀이 다운로드되었습니다.');
      } catch (err: unknown) {
        console.error('[WITHHOLDING_EXPORT_ERROR]', err);
        toast.error('원천징수 집계 엑셀 내보내기 중 오류가 발생했습니다.');
      }
    },
    []
  );

  return { exportWithholdingExcel };
}
