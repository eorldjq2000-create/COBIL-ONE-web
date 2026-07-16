import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\PayStubViewer.tsx"

code = """import React, { useRef, useState, useEffect } from 'react';
import { X, Printer, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { PayrollSettings, defaultPayrollSettings } from './PayrollSettingsModal';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface PayStubViewerProps {
  companyCode: string;
  payroll: any;
  settings: PayrollSettings;
  isOpen: boolean;
  onClose: () => void;
  companyName?: string;
}

export default function PayStubViewer({ companyCode, payroll, settings, isOpen, onClose, companyName = '우리회사' }: PayStubViewerProps) {
  const printRef = useRef<HTMLDivElement>(null);
  
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [attStats, setAttStats] = useState({
    workingDays: 0,
    totalWorkingHours: 0,
    overtimeHours: 0,
    extendedHours: 0,
    nightHours: 0,
    holidayHours: 0
  });

  useEffect(() => {
    if (!isOpen || !payroll || !companyCode) return;
    
    const fetchAttendance = async () => {
      setLoadingAtt(true);
      try {
        const q = query(
          collection(db, 'Companies', companyCode, 'Attendance'),
          where('employee_name', '==', payroll.employee_name)
        );
        const snap = await getDocs(q);
        const records = snap.docs.map(d => d.data());
        
        // Filter by month
        const monthRecords = records.filter(r => r.date && r.date.startsWith(payroll.month));
        
        let workingDays = 0;
        let totalWorkingHours = 0;
        let nightHours = 0;
        let holidayHours = 0;
        
        // Group by week to calculate weekly overtime (extended hours)
        const weeklyHours: { [week: string]: number } = {};
        let dailyOvertimeTotal = 0;
        
        monthRecords.forEach(r => {
          if (!r.check_in) return;
          workingDays++;
          
          if (!r.check_out) return;
          
          const [inH, inM] = r.check_in.split(':').map(Number);
          const [outH, outM] = r.check_out.split(':').map(Number);
          
          let durationMinutes = (outH * 60 + outM) - (inH * 60 + inM);
          if (durationMinutes < 0) durationMinutes += 24 * 60; // crossed midnight
          
          let hours = durationMinutes / 60;
          if (hours >= 8) hours -= 1; // 1 hour break deduction
          
          totalWorkingHours += hours;
          
          // Date parsing for day of week
          const d = new Date(r.date);
          const dayOfWeek = d.getDay(); // 0=Sun, 6=Sat
          
          // ISO week string (simple approximation: Year-WeekNumber)
          const dCpy = new Date(d);
          dCpy.setHours(0, 0, 0, 0);
          dCpy.setDate(dCpy.getDate() + 3 - (dCpy.getDay() + 6) % 7);
          const week1 = new Date(dCpy.getFullYear(), 0, 4);
          const weekNum = 1 + Math.round(((dCpy.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
          const weekStr = `${dCpy.getFullYear()}-W${weekNum}`;
          
          if (!weeklyHours[weekStr]) weeklyHours[weekStr] = 0;
          
          // Night Hours (22:00 to 06:00)
          // Simplified: check if check_in > 22 or check_out < 06 etc.
          // For precision, we calculate overlap of [inTime, outTime] with [22:00, 30:00]
          const startMin = inH * 60 + inM;
          const endMin = startMin + durationMinutes; // before break deduction
          
          // Overlap with 22:00-30:00 (1320-1800) or 00:00-06:00 (0-360)
          const getOverlap = (s1: number, e1: number, s2: number, e2: number) => Math.max(0, Math.min(e1, e2) - Math.max(s1, s2));
          let nightMins = getOverlap(startMin, endMin, 1320, 1800) + getOverlap(startMin, endMin, 0, 360);
          
          // Also if crossed midnight, startMin might be 23:00 (1380), endMin 02:00 (1500)
          // So the above handles it if endMin > 1440.
          if (nightMins > 0) {
            nightHours += nightMins / 60;
          }
          
          if (dayOfWeek === 0) {
            // Sunday (Legal Holiday)
            holidayHours += hours;
          } else {
            // Monday to Saturday
            let dailyReg = hours;
            if (hours > 8) {
              dailyOvertimeTotal += (hours - 8);
              dailyReg = 8;
            }
            weeklyHours[weekStr] += dailyReg;
          }
        });
        
        let weeklyOvertimeTotal = 0;
        Object.values(weeklyHours).forEach(regHours => {
          if (regHours > 40) {
            weeklyOvertimeTotal += (regHours - 40);
          }
        });
        
        const isFive = settings.isFiveOrMore !== false;
        
        setAttStats({
          workingDays,
          totalWorkingHours: Number(totalWorkingHours.toFixed(1)),
          // 초과근로수당시간 = (Daily Overtime + Weekly Overtime) * (isFive ? 1.5 : 1.0)
          // Wait, user's screenshot separates "초과근로수당시간" (Overtime) and "연장근로수당시간" (Extended).
          // Usually they are the same thing. Let's map both to overtime for simplicity or put the actual hours.
          // The requested rule: multiplier 1.5 for >=5, 1.0 for <5.
          // Actually, let's just store the raw hours, and calculate the amount with multipliers later.
          overtimeHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          extendedHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)), // duplicate for display
          nightHours: Number(nightHours.toFixed(1)),
          holidayHours: Number(holidayHours.toFixed(1))
        });
        
      } catch (e) {
        console.error("Failed to fetch attendance for pay stub", e);
      } finally {
        setLoadingAtt(false);
      }
    };
    
    fetchAttendance();
  }, [isOpen, payroll, companyCode]);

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

  // Hourly Wage Calculation
  const hourlyWage = Math.floor(baseAndBonus / 209);
  
  // Allowances calculation based on 5-employee rule
  const mult = settings.isFiveOrMore === false ? 1.0 : 1.5;
  const nightMult = settings.isFiveOrMore === false ? 1.0 : 0.5; // night is usually +0.5x on top of regular, if <5 it's just 1.0x (meaning no extra 0.5x, but wait, night allowance is totally exempt for <5. So 0x extra).
  const actualNightMult = settings.isFiveOrMore === false ? 0 : 0.5;
  
  const overtimeAllowance = Math.floor(attStats.overtimeHours * hourlyWage * mult);
  const nightAllowance = Math.floor(attStats.nightHours * hourlyWage * actualNightMult);
  const holidayAllowance = Math.floor(attStats.holidayHours * hourlyWage * mult);
  
  // Total calculated Net Pay
  // The actual net pay saved in DB is payroll.net_pay.
  // We just display it. 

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
            th, td { border: 1px solid black; padding: 8px; }
            th { background-color: #f3f4f6; }
            .title { text-align: center; font-size: 24px; font-weight: bold; margin-bottom: 5px; }
            .subtitle { text-align: center; font-size: 14px; margin-bottom: 20px; color: #555; }
            .info-text { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; }
            .text-right { text-align: right; }
            .font-bold { font-weight: bold; }
          </style>
        </head>
        <body>
          ${content.innerHTML}
          <script>
            window.onload = () => { window.print(); window.close(); }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleExcel = () => {
    // 1. Employee Info
    const wsData: any[][] = [];
    wsData.push(['급여명세서']);
    wsData.push([]);
    wsData.push([`성명: ${payroll.employee_name}`, `지급월: ${payroll.month}`, `회사명: ${companyName}`]);
    wsData.push([]);

    // 2. Pay Details
    wsData.push(['지급 내역', '', '공제 내역', '']);
    wsData.push(['항목', '금액', '항목', '금액']);
    wsData.push(['기본급', Number(payroll.base_salary), '건강보험', health]);
    wsData.push(['성과/수당', Number(payroll.bonus || 0), '장기요양보험', longTermCare]);
    wsData.push(['식대*', 0, '국민연금', pension]);
    wsData.push(['', '', '고용보험', employment]);
    wsData.push(['', '', '소득세', incomeTax]);
    wsData.push(['', '', '지방소득세', localTax]);
    if (otherDeduction !== 0) {
      wsData.push(['', '', '기타공제(조정분)', otherDeduction]);
    }
    wsData.push(['과세합계', baseAndBonus, '비과세합계', 0]);
    wsData.push(['지급합계', baseAndBonus, '공제합계', savedDeduction]);
    wsData.push(['실수령액', Number(payroll.net_pay || 0), '', '']);
    wsData.push([]);
    
    // 3. Attendance Details
    wsData.push(['근로일수', '총 근로시간', '초과근로수당시간', '연장근로수당시간']);
    wsData.push([attStats.workingDays, attStats.totalWorkingHours, attStats.overtimeHours, attStats.overtimeHours]);
    wsData.push(['야간근로수당시간', '휴일근로수당시간', '통상시급', '부양가족 수']);
    wsData.push([attStats.nightHours, attStats.holidayHours, hourlyWage, 1]);
    wsData.push([]);
    
    // 4. Calculations
    wsData.push(['계산방법(산출식)']);
    wsData.push(['항목', '산출방법', '항목', '산출방법']);
    wsData.push([
      '초과근로임금', `초과근로시간 * 통상시급${settings.isFiveOrMore !== false ? ' * 1.5' : ''}`, 
      '연장근로수당', `연장근로시간 * 통상시급${settings.isFiveOrMore !== false ? ' * 1.5' : ''}`
    ]);
    wsData.push([
      '야간근로수당', settings.isFiveOrMore !== false ? '야간근로시간 * 통상시급 * 0.5' : '5인 미만 미적용', 
      '휴일근로수당', `휴일근로시간 * 통상시급${settings.isFiveOrMore !== false ? ' * 1.5' : ''}`
    ]);

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "급여명세서");
    XLSX.writeFile(wb, `급여명세서_${payroll.employee_name}_${payroll.month}.xlsx`);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="font-bold text-lg text-gray-800">급여명세서 뷰어</h2>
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

        <div className="p-6 overflow-y-auto bg-gray-50">
          <div ref={printRef} className="bg-white p-8 border shadow-sm max-w-[800px] mx-auto text-black">
            <h1 className="text-3xl font-bold text-center mb-2">급여명세서</h1>
            <p className="text-center text-gray-500 mb-8">{payroll.month.split('-')[0]}년 {payroll.month.split('-')[1]}월 귀속</p>
            
            <div className="flex justify-between items-end mb-4 font-medium">
              <div>성명: <span className="font-bold">{payroll.employee_name}</span> 님</div>
              <div>회사명: <span className="font-bold">{companyName}</span></div>
            </div>

            <table className="w-full border-collapse border border-black mb-6 text-sm text-center">
              <thead>
                <tr>
                  <th className="border border-black bg-gray-200 p-2" colSpan={2}>지급 내역</th>
                  <th className="border border-black bg-gray-200 p-2" colSpan={2}>공제 내역</th>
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
                  <td className="border border-black p-2">성과/수당</td>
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
                  <td className="border border-black p-2">기타공제(조정분)</td>
                  <td className="border border-black p-2 text-right pr-4">{otherDeduction.toLocaleString()}원</td>
                </tr>
                )}
                <tr>
                  <th className="border border-black bg-gray-50 p-2">과세합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold">{baseAndBonus.toLocaleString()}원</td>
                  <th className="border border-black bg-gray-50 p-2">비과세합계</th>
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

            {loadingAtt ? (
              <div className="text-center p-4 text-sm text-gray-500">근태 기록 동기화 중...</div>
            ) : (
              <table className="w-full border-collapse border border-black mb-6 text-sm text-center">
                <tbody>
                  <tr>
                    <th className="border border-black bg-gray-100 p-2 w-[25%]">근로일수</th>
                    <th className="border border-black bg-gray-100 p-2 w-[25%]">총 근로시간</th>
                    <th className="border border-black bg-gray-100 p-2 w-[25%]">초과근로수당시간</th>
                    <th className="border border-black bg-gray-100 p-2 w-[25%]">연장근로수당시간</th>
                  </tr>
                  <tr>
                    <td className="border border-black p-2">{attStats.workingDays}일</td>
                    <td className="border border-black p-2">{attStats.totalWorkingHours}시간</td>
                    <td className="border border-black p-2">{attStats.overtimeHours}시간</td>
                    <td className="border border-black p-2">{attStats.extendedHours}시간</td>
                  </tr>
                  <tr>
                    <th className="border border-black bg-gray-100 p-2">야간근로수당시간</th>
                    <th className="border border-black bg-gray-100 p-2">휴일근로수당시간</th>
                    <th className="border border-black bg-gray-100 p-2">통상시급</th>
                    <th className="border border-black bg-gray-100 p-2">부양가족 수</th>
                  </tr>
                  <tr>
                    <td className="border border-black p-2">{attStats.nightHours}시간</td>
                    <td className="border border-black p-2">{attStats.holidayHours}시간</td>
                    <td className="border border-black p-2">{hourlyWage.toLocaleString()}원</td>
                    <td className="border border-black p-2">1명</td>
                  </tr>
                </tbody>
              </table>
            )}

            <table className="w-full border-collapse border border-black text-sm text-center mb-4">
              <thead>
                <tr>
                  <th className="border border-black bg-gray-200 p-2" colSpan={4}>계산방법(산출식) {settings.isFiveOrMore === false && <span className="text-red-600 font-bold ml-2">(5인 미만 사업장: 가산수당 1.5배 미적용)</span>}</th>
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
                  <td className="border border-black p-2">초과근로시간 * 통상시급{settings.isFiveOrMore !== false ? ' * 1.5' : ''}</td>
                  <td className="border border-black p-2">연장근로수당</td>
                  <td className="border border-black p-2">연장근로시간 * 통상시급{settings.isFiveOrMore !== false ? ' * 1.5' : ''}</td>
                </tr>
                <tr>
                  <td className="border border-black p-2">야간근로수당</td>
                  <td className="border border-black p-2">{settings.isFiveOrMore !== false ? '야간근로시간 * 통상시급 * 0.5' : '해당 없음 (5인미만)'}</td>
                  <td className="border border-black p-2">휴일근로수당</td>
                  <td className="border border-black p-2">휴일근로시간 * 통상시급{settings.isFiveOrMore !== false ? ' * 1.5' : ''}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
"""

with open(file_path, "w", encoding="utf-8") as f:
    f.write(code)

print("Updated PayStubViewer.tsx")
