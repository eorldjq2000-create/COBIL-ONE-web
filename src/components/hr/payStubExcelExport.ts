import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { nonTaxable } from '@/lib/payroll/incomeTax';
import { logPiiDownload } from '@/lib/audit/accessBeacon';

export interface PayStubExcelData {
  payroll: any;
  companyName: string;
  currentBase: number;
  currentBonus: number;
  currentMeals: number;
  currentPension: number;
  currentHealth: number;
  currentLongTermCare: number;
  currentEmployment: number;
  currentIncomeTax: number;
  currentLocalTax: number;
  currentOtherDeduction: number;
  currentTaxable: number;
  currentTotalPay: number;
  currentTotalDeduction: number;
  currentNetPay: number;
  currentWorkingDays: number;
  currentTotalWorkingHours: number;
  currentOvertimeHours: number;
  currentExtendedHours: number;
  currentNightHours: number;
  currentHolidayHours: number;
  currentHourlyWage: number;
  currentDependents: number;
  isFive: boolean;
}

export async function exportPayStubToExcel(data: PayStubExcelData) {
  if (!(await logPiiDownload('dl.paystub', { ids: data.payroll?.employee_uid ? [data.payroll.employee_uid] : [], count: 1 }))) return;

  const ExcelJS = await loadExcelJsEngine("excel-load-paystub");
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('급여명세서');

  const wsData: any[][] = [];
  wsData.push(['급여명세서']);
  wsData.push([]);
  wsData.push([
    `성명: ${data.payroll.employee_name}`,
    `지급월: ${data.payroll.month}`,
    `회사명: ${data.companyName}`,
  ]);
  wsData.push([]);

  wsData.push(['지급 내역', '', '공제 내역', '']);
  wsData.push(['항목', '금액', '항목', '금액']);
  wsData.push(['기본급', data.currentBase, '건강보험', data.currentHealth]);
  wsData.push(['성과/수당', data.currentBonus, '장기요양보험', data.currentLongTermCare]);
  wsData.push(['식대', data.currentMeals, '국민연금', data.currentPension]);
  wsData.push(['', '', '고용보험', data.currentEmployment]);
  wsData.push(['', '', '소득세', data.currentIncomeTax]);
  wsData.push(['', '', '지방소득세', data.currentLocalTax]);
  if (data.currentOtherDeduction !== 0) {
    wsData.push(['', '', '기타공제(조정분)', data.currentOtherDeduction]);
  }
  wsData.push(['과세합계', data.currentTaxable, '비과세합계', nonTaxable({ meals: data.currentMeals }).totalNonTaxable]);
  wsData.push(['지급합계', data.currentTotalPay, '공제합계', data.currentTotalDeduction]);
  wsData.push(['실수령액', data.currentNetPay, '', '']);
  wsData.push([]);

  wsData.push(['근로일수', '총 근로시간', '초과근로수당시간', '연장근로수당시간']);
  wsData.push([
    data.currentWorkingDays,
    data.currentTotalWorkingHours,
    data.currentOvertimeHours,
    data.currentExtendedHours,
  ]);
  wsData.push(['야간근로수당시간', '휴일근로수당시간', '통상시급', '부양가족 수']);
  wsData.push([
    data.currentNightHours,
    data.currentHolidayHours,
    data.currentHourlyWage,
    data.currentDependents,
  ]);
  wsData.push([]);

  wsData.push(['계산방법(산출식)']);
  wsData.push(['항목', '산출방법', '항목', '산출방법']);
  wsData.push([
    '초과근로임금',
    `초과근로시간 * 통상시급${data.isFive ? ' * 1.5' : ''}`,
    '연장근로수당',
    `연장근로시간 * 통상시급${data.isFive ? ' * 1.5' : ''}`,
  ]);
  wsData.push([
    '야간근로수당',
    data.isFive ? '야간근로시간 * 통상시급 * 0.5' : '해당 없음 (5인미만)',
    '휴일근로수당',
    `휴일근로시간 * 통상시급${data.isFive ? ' * 1.5' : ''}`,
  ]);

  worksheet.addRows(wsData);

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `급여명세서_${data.payroll.employee_name}_${data.payroll.month}.xlsx`;
  a.click();
  window.URL.revokeObjectURL(url);
}
