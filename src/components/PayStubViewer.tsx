import React, { useRef } from 'react';
import { X, Printer, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { PayrollSettings, defaultPayrollSettings } from './PayrollSettingsModal';

interface PayStubViewerProps {
  payroll: any;
  settings: PayrollSettings;
  isOpen: boolean;
  onClose: () => void;
  companyName?: string;
}

export default function PayStubViewer({ payroll, settings, isOpen, onClose, companyName = '회사명' }: PayStubViewerProps) {
  const printRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !payroll) return null;

  // Calculate detailed taxes
  const baseAndBonus = Number(payroll.base_salary || 0) + Number(payroll.bonus || 0);
  
  const pension = Math.floor(baseAndBonus * (settings.nationalPension / 100) / 10) * 10;
  const health = Math.floor(baseAndBonus * (settings.healthInsurance / 100) / 10) * 10;
  const longTermCare = Math.floor(health * (settings.longTermCare / 100) / 10) * 10;
  const employment = Math.floor(baseAndBonus * (settings.employmentInsurance / 100) / 10) * 10;
  const incomeTax = Math.floor(baseAndBonus * (settings.incomeTaxRate / 100) / 10) * 10;
  const localTax = Math.floor(incomeTax * (settings.localTaxRate / 100) / 10) * 10;

  // sum of calculated deductions
  const calcTotalDeduction = pension + health + longTermCare + employment + incomeTax + localTax;
  
  // if user manually typed deduction different from calculated, put difference in 'Other'
  const savedDeduction = Number(payroll.deduction || 0);
  const otherDeduction = savedDeduction - calcTotalDeduction;

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    
    // Create a new window for printing
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>급여명세서 인쇄</title>
          <style>
            body { font-family: 'Malgun Gothic', sans-serif; padding: 20px; color: black; background: white; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; text-align: center; }
            th, td { border: 1px solid #000; padding: 8px; }
            th { background-color: #f3f4f6; font-weight: bold; }
            .title { text-align: center; font-size: 24px; font-weight: bold; margin-bottom: 20px; border: 2px solid #000; padding: 15px; }
            .text-right { text-align: right; padding-right: 15px; }
            .text-left { text-align: left; padding-left: 15px; }
            .bg-gray { background-color: #f3f4f6; }
            @media print {
              body { padding: 0; }
              @page { margin: 1cm; }
            }
          </style>
        </head>
        <body>
          ${content.innerHTML}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    // setTimeout to ensure styles are loaded before printing
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  const handleExcel = () => {
    if (!printRef.current) return;
    
    const table = printRef.current.querySelector('table');
    if (!table) return;

    // Use standard xlsx table to book
    const wb = XLSX.utils.table_to_book(table, { sheet: "급여명세서", raw: true });
    
    // Download
    XLSX.writeFile(wb, `${payroll.month}_급여명세서_${payroll.employee_name}.xlsx`);
  };

  // Parsing month for display
  const [year, month] = (payroll.month || '').split('-');
  const displayMonth = `${year}년 ${month}월`;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden text-black">
        {/* Header */}
        <div className="flex justify-between items-center p-4 border-b">
          <h2 className="font-bold text-lg">급여명세서 미리보기</h2>
          <div className="flex gap-2">
            <button onClick={handlePrint} className="flex items-center gap-1 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition">
              <Printer className="w-4 h-4" /> 인쇄
            </button>
            <button onClick={handleExcel} className="flex items-center gap-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-sm font-medium transition">
              <Download className="w-4 h-4" /> 엑셀 저장
            </button>
            <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded text-gray-500 ml-2"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {/* Content (Printable Area) */}
        <div className="flex-1 overflow-y-auto p-8 bg-gray-50" id="paystub-print-area">
          <div ref={printRef} className="bg-white border p-10 max-w-[800px] mx-auto shadow-sm">
            <div className="title text-center text-2xl font-bold border-2 border-black p-4 mb-6">
              {displayMonth} 급여명세서
            </div>

            <table className="w-full border-collapse border border-black mb-6 text-sm text-center">
              <tbody>
                <tr>
                  <th className="border border-black bg-gray-100 p-2 w-[15%]">성명</th>
                  <td className="border border-black p-2 w-[20%]">{payroll.employee_name}</td>
                  <th className="border border-black bg-gray-100 p-2 w-[15%]">생년월일</th>
                  <td className="border border-black p-2 w-[20%]"></td>
                  <th className="border border-black bg-gray-100 p-2 w-[15%]">사원번호</th>
                  <td className="border border-black p-2 w-[15%]"></td>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2">지급일</th>
                  <td className="border border-black p-2">{payroll.month}-25</td>
                  <th className="border border-black bg-gray-100 p-2">직급</th>
                  <td className="border border-black p-2"></td>
                  <th className="border border-black bg-gray-100 p-2">업무</th>
                  <td className="border border-black p-2"></td>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2">급여계좌</th>
                  <td className="border border-black p-2" colSpan={5}></td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse border border-black mb-6 text-sm text-center">
              <thead>
                <tr>
                  <th className="border border-black bg-gray-200 p-2" colSpan={4}>지급 및 공제내역</th>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2" colSpan={2}>지급내역</th>
                  <th className="border border-black bg-gray-100 p-2" colSpan={2}>공제내역</th>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-50 p-2 w-[25%]">항목</th>
                  <th className="border border-black bg-gray-50 p-2 w-[25%]">금액</th>
                  <th className="border border-black bg-gray-50 p-2 w-[25%]">항목</th>
                  <th className="border border-black bg-gray-50 p-2 w-[25%]">금액</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black p-2">기본급</td>
                  <td className="border border-black p-2 text-right pr-4">{Number(payroll.base_salary).toLocaleString()}원</td>
                  <td className="border border-black p-2">건강보험</td>
                  <td className="border border-black p-2 text-right pr-4">{health.toLocaleString()}원</td>
                </tr>
                <tr>
                  <td className="border border-black p-2">성과수당</td>
                  <td className="border border-black p-2 text-right pr-4">{Number(payroll.bonus || 0).toLocaleString()}원</td>
                  <td className="border border-black p-2">장기요양보험</td>
                  <td className="border border-black p-2 text-right pr-4">{longTermCare.toLocaleString()}원</td>
                </tr>
                <tr>
                  <td className="border border-black p-2">식대*</td>
                  <td className="border border-black p-2 text-right pr-4">0원</td>
                  <td className="border border-black p-2">국민연금</td>
                  <td className="border border-black p-2 text-right pr-4">{pension.toLocaleString()}원</td>
                </tr>
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 text-right pr-4"></td>
                  <td className="border border-black p-2">고용보험</td>
                  <td className="border border-black p-2 text-right pr-4">{employment.toLocaleString()}원</td>
                </tr>
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 text-right pr-4"></td>
                  <td className="border border-black p-2">소득세</td>
                  <td className="border border-black p-2 text-right pr-4">{incomeTax.toLocaleString()}원</td>
                </tr>
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 text-right pr-4"></td>
                  <td className="border border-black p-2">지방소득세</td>
                  <td className="border border-black p-2 text-right pr-4">{localTax.toLocaleString()}원</td>
                </tr>
                {otherDeduction !== 0 && (
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 text-right pr-4"></td>
                  <td className="border border-black p-2">기타공제(조정액)</td>
                  <td className="border border-black p-2 text-right pr-4">{otherDeduction.toLocaleString()}원</td>
                </tr>
                )}
                <tr>
                  <th className="border border-black bg-gray-50 p-2">과세합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold">{baseAndBonus.toLocaleString()}원</td>
                  <th className="border border-black bg-gray-50 p-2">비과세합계*</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold">0원</td>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2">지급합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold text-blue-700">{baseAndBonus.toLocaleString()}원</td>
                  <th className="border border-black bg-gray-100 p-2">공제합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold text-red-600">{savedDeduction.toLocaleString()}원</td>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-200 p-3" colSpan={2}>실지급액</th>
                  <td className="border border-black p-3 text-right pr-4 font-bold text-lg" colSpan={2}>
                    {Number(payroll.net_pay || 0).toLocaleString()}원
                  </td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse border border-black mb-6 text-sm text-center">
              <tbody>
                <tr>
                  <th className="border border-black bg-gray-100 p-2 w-[25%]">근로일수</th>
                  <th className="border border-black bg-gray-100 p-2 w-[25%]">총 근로시간</th>
                  <th className="border border-black bg-gray-100 p-2 w-[25%]">초과근로수당시간</th>
                  <th className="border border-black bg-gray-100 p-2 w-[25%]">연장근로수당시간</th>
                </tr>
                <tr>
                  <td className="border border-black p-2">0</td>
                  <td className="border border-black p-2">0</td>
                  <td className="border border-black p-2">0</td>
                  <td className="border border-black p-2">0</td>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2">야간근로수당시간</th>
                  <th className="border border-black bg-gray-100 p-2">휴일근로수당시간</th>
                  <th className="border border-black bg-gray-100 p-2">통상시급</th>
                  <th className="border border-black bg-gray-100 p-2">부양가족 수</th>
                </tr>
                <tr>
                  <td className="border border-black p-2">0</td>
                  <td className="border border-black p-2">0</td>
                  <td className="border border-black p-2">0원</td>
                  <td className="border border-black p-2">1</td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse border border-black text-sm text-center mb-4">
              <thead>
                <tr>
                  <th className="border border-black bg-gray-200 p-2" colSpan={4}>계산방법(산출식)</th>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2 w-[20%]">항목</th>
                  <th className="border border-black bg-gray-100 p-2 w-[30%]">산출방법</th>
                  <th className="border border-black bg-gray-100 p-2 w-[20%]">항목</th>
                  <th className="border border-black bg-gray-100 p-2 w-[30%]">산출방법</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black p-2">초과근로임금</td>
                  <td className="border border-black p-2">초과근로임금시간 * 통상시급</td>
                  <td className="border border-black p-2">연장근로수당</td>
                  <td className="border border-black p-2">연장근로수당시간 * 통상시급 * 0.5</td>
                </tr>
                <tr>
                  <td className="border border-black p-2">야간근로수당</td>
                  <td className="border border-black p-2">야간근로수당시간 * 통상시급 * 0.5</td>
                  <td className="border border-black p-2">휴일근로수당</td>
                  <td className="border border-black p-2">휴일근로수당시간 * 통상시급 * 0.5</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
