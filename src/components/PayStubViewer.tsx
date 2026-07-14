import React, { useRef, useState, useEffect } from 'react';
import { X, Printer, Download, AlertCircle, Edit, Save } from 'lucide-react';
import * as XLSX from 'xlsx';
import { PayrollSettings, defaultPayrollSettings } from './PayrollSettingsModal';
import { collection, getDocs, query, where, doc, updateDoc, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toast } from 'sonner';

interface PayStubViewerProps {
  companyCode: string;
  payroll: any;
  settings: PayrollSettings;
  isOpen: boolean;
  onClose: () => void;
  companyName?: string;
  onSaved?: () => void;
  initialEditMode?: boolean;
}

export default function PayStubViewer({ companyCode, payroll, settings, isOpen, onClose, companyName = '우리회사', onSaved, initialEditMode = false }: PayStubViewerProps) {
  const printRef = useRef<HTMLDivElement>(null);
  
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);
  const [attStats, setAttStats] = useState({
    workingDays: 0,
    totalWorkingHours: 0,
    overtimeHours: 0,
    extendedHours: 0,
    nightHours: 0,
    holidayHours: 0
  });

  // 수정 관련 상태
  const [isEditing, setIsEditing] = useState(false);
  const [editValues, setEditValues] = useState({
    baseSalary: 0,
    bonus: 0,
    meals: 0,
    carAllowance: 0,
    childAllowance: 0,
    tenureAllowance: 0,
    otherAllowance: 0,
    health: 0,
    longTermCare: 0,
    pension: 0,
    employment: 0,
    incomeTax: 0,
    localTax: 0,
    otherDeduction: 0,
    workingDays: 0,
    totalWorkingHours: 0,
    overtimeHours: 0,
    extendedHours: 0,
    nightHours: 0,
    holidayHours: 0,
    hourlyWage: 0,
    dependents: 1
  });

  // 5인 미만 사업장 여부에 따른 배율 분기
  const isFive = settings.isFiveOrMore !== false;
  const mult = isFive ? 1.5 : 1.0;
  const nightMult = isFive ? 0.5 : 0;

  useEffect(() => {
    if (!isOpen || !payroll || !companyCode) return;
    
    const fetchAttendance = async () => {
      setLoadingAtt(true);
      setAttError(null);
      try {
        const firstDay = `${payroll.month}-01`;
        const lastDay = `${payroll.month}-31`;
        const q = query(
          collection(db, 'Companies', companyCode, 'Attendance'),
          where('date', '>=', firstDay),
          where('date', '<=', lastDay)
        );
        const snap = await getDocs(q);
        const records = snap.docs.map(d => d.data());
        
        const targetUid = payroll.employee_uid;
        const targetName = (payroll.employee_name || '').trim();
        const monthRecords = records.filter(r => {
          if (targetUid && r.uid) {
            return r.uid === targetUid;
          }
          const empName = (r.employee_name || r.user_name || r.name || '').trim();
          return empName === targetName;
        });

        if (monthRecords.length === 0) {
          setAttError('해당 직원의 이번 달 근태 기록이 없습니다. (이름을 확인해 주세요)');
        }
        
        let workingDays = 0;
        let totalWorkingHours = 0;
        let nightHours = 0;
        let holidayHours = 0;
        
        const weeklyHours: { [week: string]: number } = {};
        let dailyOvertimeTotal = 0;
        
        monthRecords.forEach(r => {
          if (!r.check_in) return;
          workingDays++;
          if (!r.check_out) return;
          
          const [inH, inM] = r.check_in.split(':').map(Number);
          const [outH, outM] = r.check_out.split(':').map(Number);
          
          let durationMinutes = (outH * 60 + outM) - (inH * 60 + inM);
          if (durationMinutes < 0) durationMinutes += 24 * 60;
          
          let breakMinutes = 0;
          if (durationMinutes >= 9 * 60) {
            breakMinutes = 60;
          } else if (durationMinutes >= 4.5 * 60) {
            breakMinutes = 30;
          }
          
          let hours = (durationMinutes - breakMinutes) / 60;
          totalWorkingHours += hours;
          
          const d = new Date(r.date);
          const dayOfWeek = d.getDay();
          
          const dCpy = new Date(d);
          dCpy.setHours(0, 0, 0, 0);
          dCpy.setDate(dCpy.getDate() + 3 - (dCpy.getDay() + 6) % 7);
          const week1 = new Date(dCpy.getFullYear(), 0, 4);
          const weekNum = 1 + Math.round(((dCpy.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
          const weekStr = `${dCpy.getFullYear()}-W${weekNum}`;
          
          if (!weeklyHours[weekStr]) weeklyHours[weekStr] = 0;
          
          const startMin = inH * 60 + inM;
          const endMin = startMin + durationMinutes;
          
          const getOverlap = (s1: number, e1: number, s2: number, e2: number) => Math.max(0, Math.min(e1, e2) - Math.max(s1, s2));
          let nightMins = getOverlap(startMin, endMin, 1320, 1800) + getOverlap(startMin, endMin, 0, 360);
          
          if (nightMins > 0) {
            nightHours += nightMins / 60;
          }
          
          if (dayOfWeek === 0) {
            holidayHours += hours;
          } else {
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
        
        setAttStats({
          workingDays,
          totalWorkingHours: Number(totalWorkingHours.toFixed(1)),
          overtimeHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          extendedHours: Number((dailyOvertimeTotal + weeklyOvertimeTotal).toFixed(1)),
          nightHours: Number(nightHours.toFixed(1)),
          holidayHours: Number(holidayHours.toFixed(1))
        });
      } catch (e: any) {
        console.error("Failed to fetch attendance for pay stub", e);
        setAttError(`근태 데이터를 불러오는 중 오류가 발생했습니다: ${e.message}`);
      } finally {
        setLoadingAtt(false);
      }
    };
    
    fetchAttendance();
  }, [isOpen, payroll, companyCode]);

  // attendance 데이터 완료 후 editValues 초기화
  useEffect(() => {
    if (!isOpen || !payroll) return;

    // 계산식 디폴트 구하기
    const baseAndBonus = Number(payroll.base_salary || 0) + Number(payroll.bonus || 0);
    const defPension = Math.floor(baseAndBonus * (settings.nationalPension / 100) / 10) * 10;
    const defHealth = Math.floor(baseAndBonus * (settings.healthInsurance / 100) / 10) * 10;
    const defLongTermCare = Math.floor(defHealth * (settings.longTermCare / 100) / 10) * 10;
    const defEmployment = Math.floor(baseAndBonus * (settings.employmentInsurance / 100) / 10) * 10;
    const defIncomeTax = Math.floor(baseAndBonus * (settings.incomeTaxRate / 100) / 10) * 10;
    const defLocalTax = Math.floor(defIncomeTax * (settings.localTaxRate / 100) / 10) * 10;
    
    const defCalcTotalDeduction = defPension + defHealth + defLongTermCare + defEmployment + defIncomeTax + defLocalTax;
    const defSavedDeduction = Number(payroll.deduction || 0);
    const defOtherDeduction = defSavedDeduction - defCalcTotalDeduction;
    const defHourlyWage = Math.floor(baseAndBonus / 209);

    setEditValues({
      baseSalary: payroll.base_salary !== undefined ? Number(payroll.base_salary) : 0,
      bonus: payroll.bonus !== undefined ? Number(payroll.bonus) : 0,
      meals: payroll.meals !== undefined ? Number(payroll.meals) : 0,
      carAllowance: payroll.car_allowance !== undefined ? Number(payroll.car_allowance) : 0,
      childAllowance: payroll.child_allowance !== undefined ? Number(payroll.child_allowance) : 0,
      tenureAllowance: payroll.tenure_allowance !== undefined ? Number(payroll.tenure_allowance) : 0,
      otherAllowance: payroll.other_allowance !== undefined ? Number(payroll.other_allowance) : 0,
      health: payroll.health !== undefined ? Number(payroll.health) : defHealth,
      longTermCare: payroll.long_term_care !== undefined ? Number(payroll.long_term_care) : defLongTermCare,
      pension: payroll.pension !== undefined ? Number(payroll.pension) : defPension,
      employment: payroll.employment !== undefined ? Number(payroll.employment) : defEmployment,
      incomeTax: payroll.income_tax !== undefined ? Number(payroll.income_tax) : defIncomeTax,
      localTax: payroll.local_tax !== undefined ? Number(payroll.local_tax) : defLocalTax,
      otherDeduction: payroll.other_deduction !== undefined ? Number(payroll.other_deduction) : defOtherDeduction,
      workingDays: payroll.working_days !== undefined ? Number(payroll.working_days) : attStats.workingDays,
      totalWorkingHours: payroll.total_working_hours !== undefined ? Number(payroll.total_working_hours) : attStats.totalWorkingHours,
      overtimeHours: payroll.overtime_hours !== undefined ? Number(payroll.overtime_hours) : attStats.overtimeHours,
      extendedHours: payroll.extended_hours !== undefined ? Number(payroll.extended_hours) : attStats.extendedHours,
      nightHours: payroll.night_hours !== undefined ? Number(payroll.night_hours) : attStats.nightHours,
      holidayHours: payroll.holiday_hours !== undefined ? Number(payroll.holiday_hours) : attStats.holidayHours,
      hourlyWage: payroll.hourly_wage !== undefined ? Number(payroll.hourly_wage) : defHourlyWage,
      dependents: payroll.dependents !== undefined ? Number(payroll.dependents) : 1
    });
    setIsEditing(initialEditMode);
  }, [isOpen, payroll, attStats, settings, initialEditMode]);

  if (!isOpen || !payroll) return null;

  // 세금 계산 도우미 함수 (기본급, 성과/수당 변화에 반응)
  const updateCalculatedTaxes = (vals: typeof editValues) => {
    const taxable = vals.baseSalary + vals.bonus + vals.meals + vals.carAllowance + vals.childAllowance + vals.tenureAllowance + vals.otherAllowance;
    const pension = Math.floor(taxable * (settings.nationalPension / 100) / 10) * 10;
    const health = Math.floor(taxable * (settings.healthInsurance / 100) / 10) * 10;
    const longTermCare = Math.floor(health * (settings.longTermCare / 100) / 10) * 10;
    const employment = Math.floor(taxable * (settings.employmentInsurance / 100) / 10) * 10;
    const incomeTax = Math.floor(taxable * (settings.incomeTaxRate / 100) / 10) * 10;
    const localTax = Math.floor(incomeTax * (settings.localTaxRate / 100) / 10) * 10;
    return {
      ...vals,
      pension,
      health,
      longTermCare,
      employment,
      incomeTax,
      localTax
    };
  };

  // 기본급 변경 핸들러
  const handleBaseSalaryChange = (val: number) => {
    setEditValues(p => {
      const next = { ...p, baseSalary: val };
      next.hourlyWage = Math.floor(val / 209);
      const calculatedAllowances = Math.round(
        (next.overtimeHours * next.hourlyWage * mult) +
        (next.extendedHours * next.hourlyWage * mult) +
        (next.nightHours * next.hourlyWage * nightMult) +
        (next.holidayHours * next.hourlyWage * mult)
      );
      next.bonus = calculatedAllowances;
      return updateCalculatedTaxes(next);
    });
  };

  // 통상시급 변경 핸들러
  const handleHourlyWageChange = (val: number) => {
    setEditValues(p => {
      const next = { ...p, hourlyWage: val };
      const calculatedAllowances = Math.round(
        (next.overtimeHours * val * mult) +
        (next.extendedHours * val * mult) +
        (next.nightHours * val * nightMult) +
        (next.holidayHours * val * mult)
      );
      next.bonus = calculatedAllowances;
      return updateCalculatedTaxes(next);
    });
  };

  // 각종 근로 시간 변경 핸들러 (자동 수당 계산 연동)
  const handleHoursChange = (field: 'overtimeHours' | 'extendedHours' | 'nightHours' | 'holidayHours', val: number) => {
    setEditValues(p => {
      const next = { ...p, [field]: val };
      const calculatedAllowances = Math.round(
        (next.overtimeHours * next.hourlyWage * mult) +
        (next.extendedHours * next.hourlyWage * mult) +
        (next.nightHours * next.hourlyWage * nightMult) +
        (next.holidayHours * next.hourlyWage * mult)
      );
      next.bonus = calculatedAllowances;
      return updateCalculatedTaxes(next);
    });
  };

  // 실시간 계산 값들
  const currentBase = isEditing ? editValues.baseSalary : Number(payroll.base_salary || 0);
  const currentBonus = isEditing ? editValues.bonus : Number(payroll.bonus || 0);
  const currentMeals = isEditing ? editValues.meals : Number(payroll.meals || 0);
  
  const currentTaxable = currentBase + currentBonus; 
  const currentTotalPay = currentBase + currentBonus + currentMeals;

  const calculatedPension = Math.floor(currentTaxable * (settings.nationalPension / 100) / 10) * 10;
  const calculatedHealth = Math.floor(currentTaxable * (settings.healthInsurance / 100) / 10) * 10;
  const calculatedLongTermCare = Math.floor(calculatedHealth * (settings.longTermCare / 100) / 10) * 10;
  const calculatedEmployment = Math.floor(currentTaxable * (settings.employmentInsurance / 100) / 10) * 10;
  const calculatedIncomeTax = Math.floor(currentTaxable * (settings.incomeTaxRate / 100) / 10) * 10;
  const calculatedLocalTax = Math.floor(calculatedIncomeTax * (settings.localTaxRate / 100) / 10) * 10;

  const currentPension = isEditing ? editValues.pension : (payroll.pension !== undefined ? Number(payroll.pension) : calculatedPension);
  const currentHealth = isEditing ? editValues.health : (payroll.health !== undefined ? Number(payroll.health) : calculatedHealth);
  const currentLongTermCare = isEditing ? editValues.longTermCare : (payroll.long_term_care !== undefined ? Number(payroll.long_term_care) : calculatedLongTermCare);
  const currentEmployment = isEditing ? editValues.employment : (payroll.employment !== undefined ? Number(payroll.employment) : calculatedEmployment);
  const currentIncomeTax = isEditing ? editValues.incomeTax : (payroll.income_tax !== undefined ? Number(payroll.income_tax) : calculatedIncomeTax);
  const currentLocalTax = isEditing ? editValues.localTax : (payroll.local_tax !== undefined ? Number(payroll.local_tax) : calculatedLocalTax);
  
  const defaultTotalDeductions = calculatedPension + calculatedHealth + calculatedLongTermCare + calculatedEmployment + calculatedIncomeTax + calculatedLocalTax;
  const currentOtherDeduction = isEditing ? editValues.otherDeduction : (payroll.other_deduction !== undefined ? Number(payroll.other_deduction) : (Number(payroll.deduction || 0) - defaultTotalDeductions));

  const currentTotalDeduction = currentPension + currentHealth + currentLongTermCare + currentEmployment + currentIncomeTax + currentLocalTax + currentOtherDeduction;
  const currentNetPay = currentTotalPay - currentTotalDeduction;

  const currentWorkingDays = isEditing ? editValues.workingDays : (payroll.working_days !== undefined ? Number(payroll.working_days) : attStats.workingDays);
  const currentTotalWorkingHours = isEditing ? editValues.totalWorkingHours : (payroll.total_working_hours !== undefined ? Number(payroll.total_working_hours) : attStats.totalWorkingHours);
  const currentOvertimeHours = isEditing ? editValues.overtimeHours : (payroll.overtime_hours !== undefined ? Number(payroll.overtime_hours) : attStats.overtimeHours);
  const currentExtendedHours = isEditing ? editValues.extendedHours : (payroll.extended_hours !== undefined ? Number(payroll.extended_hours) : attStats.extendedHours);
  const currentNightHours = isEditing ? editValues.nightHours : (payroll.night_hours !== undefined ? Number(payroll.night_hours) : attStats.nightHours);
  const currentHolidayHours = isEditing ? editValues.holidayHours : (payroll.holiday_hours !== undefined ? Number(payroll.holiday_hours) : attStats.holidayHours);
  const currentHourlyWage = isEditing ? editValues.hourlyWage : (payroll.hourly_wage !== undefined ? Number(payroll.hourly_wage) : Math.floor(currentTaxable / 209));
  const currentDependents = isEditing ? editValues.dependents : (payroll.dependents !== undefined ? Number(payroll.dependents) : 1);

  const handleSave = async () => {
    try {
      const isCalculated = payroll.id.startsWith('calc-') || payroll.isCalculated;
      if (isCalculated) {
        // 자동 계산용 가상 명세서를 처음 실DB에 저장할 때 addDoc 처리
        await addDoc(collection(db, 'Companies', companyCode, 'Payrolls'), {
          employee_uid: payroll.employee_uid || '',
          employee_name: payroll.employee_name,
          base_salary: editValues.baseSalary,
          bonus: editValues.bonus,
          meals: editValues.meals,
          car_allowance: editValues.carAllowance,
          child_allowance: editValues.childAllowance,
          tenure_allowance: editValues.tenureAllowance,
          other_allowance: editValues.otherAllowance,
          health: editValues.health,
          long_term_care: editValues.longTermCare,
          pension: editValues.pension,
          employment: editValues.employment,
          income_tax: editValues.incomeTax,
          local_tax: editValues.localTax,
          other_deduction: editValues.otherDeduction,
          deduction: currentTotalDeduction,
          net_pay: currentNetPay,
          working_days: editValues.workingDays,
          total_working_hours: editValues.totalWorkingHours,
          overtime_hours: editValues.overtimeHours,
          extended_hours: editValues.extendedHours,
          night_hours: editValues.nightHours,
          holiday_hours: editValues.holidayHours,
          hourly_wage: editValues.hourlyWage,
          dependents: editValues.dependents,
          month: payroll.month,
          work_type: payroll.work_type || '근무자',
          rank: payroll.rank || '사원',
          branch: payroll.branch || '본사',
          status: 'UNPAID',
          created_at: serverTimestamp()
        });
      } else {
        const docRef = doc(db, 'Companies', companyCode, 'Payrolls', payroll.id);
        await updateDoc(docRef, {
          base_salary: editValues.baseSalary,
          bonus: editValues.bonus,
          meals: editValues.meals,
          car_allowance: editValues.carAllowance,
          child_allowance: editValues.childAllowance,
          tenure_allowance: editValues.tenureAllowance,
          other_allowance: editValues.otherAllowance,
          health: editValues.health,
          long_term_care: editValues.longTermCare,
          pension: editValues.pension,
          employment: editValues.employment,
          income_tax: editValues.incomeTax,
          local_tax: editValues.localTax,
          other_deduction: editValues.otherDeduction,
          deduction: currentTotalDeduction,
          net_pay: currentNetPay,
          working_days: editValues.workingDays,
          total_working_hours: editValues.totalWorkingHours,
          overtime_hours: editValues.overtimeHours,
          extended_hours: editValues.extendedHours,
          night_hours: editValues.nightHours,
          holiday_hours: editValues.holidayHours,
          hourly_wage: editValues.hourlyWage,
          dependents: editValues.dependents
        });
      }
      toast.success("명세서 내용이 직접 수정되어 저장되었습니다.");
      setIsEditing(false);
      if (onSaved) onSaved();
    } catch (err: any) {
      console.error(err);
      toast.error("저장 실패: " + err.message);
    }
  };

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>${payroll.month.split('-')[0]}년 ${payroll.month.split('-')[1]}월분 급여명세서 인쇄</title>
          <style>
            body { font-family: 'Malgun Gothic', sans-serif; padding: 20px; color: black; background: white; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; text-align: center; }
            th, td { border: 1px solid black; padding: 8px; }
            th { background-color: #f3f4f6; }
            .title { text-align: center; font-size: 24px; font-weight: bold; margin-bottom: 3px; }
            .month-sub { text-align: center; font-size: 18px; font-weight: bold; margin-bottom: 5px; color: #374151; }
            .subtitle { text-align: center; font-size: 13px; margin-bottom: 20px; color: #555; }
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
    const wsData: any[][] = [];
    wsData.push(['급여명세서']);
    wsData.push([]);
    wsData.push([`성명: ${payroll.employee_name}`, `지급월: ${payroll.month}`, `회사명: ${companyName}`]);
    wsData.push([]);

    wsData.push(['지급 내역', '', '공제 내역', '']);
    wsData.push(['항목', '금액', '항목', '금액']);
    wsData.push(['기본급', currentBase, '건강보험', currentHealth]);
    wsData.push(['성과/수당', currentBonus, '장기요양보험', currentLongTermCare]);
    wsData.push(['식대', currentMeals, '국민연금', currentPension]);
    wsData.push(['', '', '고용보험', currentEmployment]);
    wsData.push(['', '', '소득세', currentIncomeTax]);
    wsData.push(['', '', '지방소득세', currentLocalTax]);
    if (currentOtherDeduction !== 0) {
      wsData.push(['', '', '기타공제(조정분)', currentOtherDeduction]);
    }
    wsData.push(['과세합계', currentTaxable, '비과세합계', currentMeals]);
    wsData.push(['지급합계', currentTotalPay, '공제합계', currentTotalDeduction]);
    wsData.push(['실수령액', currentNetPay, '', '']);
    wsData.push([]);
    
    wsData.push(['근로일수', '총 근로시간', '초과근로수당시간', '연장근로수당시간']);
    wsData.push([currentWorkingDays, currentTotalWorkingHours, currentOvertimeHours, currentExtendedHours]);
    wsData.push(['야간근로수당시간', '휴일근로수당시간', '통상시급', '부양가족 수']);
    wsData.push([currentNightHours, currentHolidayHours, currentHourlyWage, currentDependents]);
    wsData.push([]);
    
    wsData.push(['계산방법(산출식)']);
    wsData.push(['항목', '산출방법', '항목', '산출방법']);
    wsData.push([
      '초과근로임금', `초과근로시간 * 통상시급${isFive ? ' * 1.5' : ''}`, 
      '연장근로수당', `연장근로시간 * 통상시급${isFive ? ' * 1.5' : ''}`
    ]);
    wsData.push([
      '야간근로수당', isFive ? '야간근로시간 * 통상시급 * 0.5' : '해당 없음 (5인미만)', 
      '휴일근로수당', `휴일근로시간 * 통상시급${isFive ? ' * 1.5' : ''}`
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
            {isEditing ? (
              <button onClick={handleSave} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-sm font-semibold transition shadow-sm">
                <Save className="w-4 h-4" /> 저장
              </button>
            ) : (
              <button onClick={() => setIsEditing(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white rounded text-sm font-semibold transition shadow-sm">
                <Edit className="w-4 h-4" /> 명세서 직접수정
              </button>
            )}
            
            {!isEditing && (
              <>
                <button onClick={handlePrint} className="flex items-center gap-1 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition">
                  <Printer className="w-4 h-4" /> 인쇄
                </button>
                <button onClick={handleExcel} className="flex items-center gap-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-sm font-medium transition">
                  <Download className="w-4 h-4" /> 엑셀 저장
                </button>
              </>
            )}
            {isEditing && (
              <button onClick={() => setIsEditing(false)} className="px-3 py-1.5 border hover:bg-gray-50 rounded text-sm font-medium">취소</button>
            )}
            <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded text-gray-500 ml-2"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto bg-gray-50">
          <div ref={printRef} className="bg-white p-8 border shadow-sm max-w-[800px] mx-auto text-black relative">
            
            {attError && !isEditing && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-red-50 text-red-600 px-4 py-2 rounded shadow border border-red-200 flex items-center gap-2 text-sm z-10 w-max max-w-[90%]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{attError}</span>
              </div>
            )}

            {isEditing && (
              <div className="mb-4 bg-yellow-50 text-yellow-800 p-3 rounded-lg border border-yellow-200 flex items-center gap-2 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 text-yellow-600 shrink-0" />
                근무일수, 근무시간, 통상시급 등을 바꾸면 상단 지급/공제 금액 및 실지급액이 자동 계산되어 반응합니다.
              </div>
            )}

            <h1 className="text-3xl font-bold text-center mb-1">급여명세서</h1>
            <p className="text-center text-lg font-bold text-neutral-700 dark:text-neutral-300 mb-3">
              {payroll.month.split('-')[0]}년 {payroll.month.split('-')[1]}월
            </p>
            <p className="text-center text-gray-500 mb-6">
              {payroll.start_date && payroll.end_date 
                ? '작업 기간: ' + payroll.start_date + ' ~ ' + payroll.end_date 
                : payroll.month.split('-')[0] + '년 ' + payroll.month.split('-')[1] + '월 귀속'}
            </p>
            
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
                  <td className="border border-black p-2 font-medium">기본급</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.baseSalary} onChange={e => handleBaseSalaryChange(Number(e.target.value))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentBase).toLocaleString()}원`
                    )}
                  </td>
                  <td className="border border-black p-2 font-medium">건강보험</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.health} onChange={e => setEditValues(p => ({ ...p, health: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentHealth).toLocaleString()}원`
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black p-2 font-medium">성과/수당</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.bonus} onChange={e => setEditValues(p => updateCalculatedTaxes({ ...p, bonus: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold text-indigo-600" />
                    ) : (
                      `${Number(currentBonus).toLocaleString()}원`
                    )}
                  </td>
                  <td className="border border-black p-2 font-medium">장기요양보험</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.longTermCare} onChange={e => setEditValues(p => ({ ...p, longTermCare: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentLongTermCare).toLocaleString()}원`
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black p-2 font-medium">식대</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.meals} onChange={e => setEditValues(p => ({ ...p, meals: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentMeals).toLocaleString()}원`
                    )}
                  </td>
                  <td className="border border-black p-2 font-medium">국민연금</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.pension} onChange={e => setEditValues(p => ({ ...p, pension: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentPension).toLocaleString()}원`
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 font-medium">고용보험</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.employment} onChange={e => setEditValues(p => ({ ...p, employment: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentEmployment).toLocaleString()}원`
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 font-medium">소득세</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.incomeTax} onChange={e => setEditValues(p => ({ ...p, incomeTax: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentIncomeTax).toLocaleString()}원`
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 font-medium">지방소득세</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.localTax} onChange={e => setEditValues(p => ({ ...p, localTax: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentLocalTax).toLocaleString()}원`
                    )}
                  </td>
                </tr>
                {(currentOtherDeduction !== 0 || isEditing) && (
                <tr>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2"></td>
                  <td className="border border-black p-2 font-medium">기타공제(조정분)</td>
                  <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
                    {isEditing ? (
                      <input type="number" value={editValues.otherDeduction} onChange={e => setEditValues(p => ({ ...p, otherDeduction: Number(e.target.value) }))} className="w-full text-right bg-transparent outline-none font-bold" />
                    ) : (
                      `${Number(currentOtherDeduction).toLocaleString()}원`
                    )}
                  </td>
                </tr>
                )}
                <tr>
                  <th className="border border-black bg-gray-50 p-2 font-bold">과세합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold">{Number(currentTaxable).toLocaleString()}원</td>
                  <th className="border border-black bg-gray-50 p-2 font-bold">비과세합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold">{Number(currentMeals).toLocaleString()}원</td>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-100 p-2 font-bold">지급합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold text-blue-700">{Number(currentTotalPay).toLocaleString()}원</td>
                  <th className="border border-black bg-gray-100 p-2 font-bold">공제합계</th>
                  <td className="border border-black p-2 text-right pr-4 font-bold text-red-600">{Number(currentTotalDeduction).toLocaleString()}원</td>
                </tr>
                <tr>
                  <th className="border border-black bg-gray-200 p-3 font-bold" colSpan={2}>실지급액</th>
                  <td className="border border-black p-3 text-right pr-4 font-bold text-lg text-indigo-700" colSpan={2}>
                    {Number(currentNetPay).toLocaleString()}원
                  </td>
                </tr>
              </tbody>
            </table>

            {loadingAtt && !isEditing ? (
              <div className="text-center p-4 text-sm text-gray-500">근태 기록 분석 중...</div>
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
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" value={editValues.workingDays} onChange={e => setEditValues(p => ({ ...p, workingDays: Number(e.target.value) }))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300" />일</div>
                      ) : (
                        `${currentWorkingDays}일`
                      )}
                    </td>
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" step="0.1" value={editValues.totalWorkingHours} onChange={e => setEditValues(p => ({ ...p, totalWorkingHours: Number(e.target.value) }))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300" />시간</div>
                      ) : (
                        `${currentTotalWorkingHours}시간`
                      )}
                    </td>
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" step="0.1" value={editValues.overtimeHours} onChange={e => handleHoursChange('overtimeHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />시간</div>
                      ) : (
                        `${currentOvertimeHours}시간`
                      )}
                    </td>
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" step="0.1" value={editValues.extendedHours} onChange={e => handleHoursChange('extendedHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />시간</div>
                      ) : (
                        `${currentExtendedHours}시간`
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th className="border border-black bg-gray-100 p-2">야간근로수당시간</th>
                    <th className="border border-black bg-gray-100 p-2">휴일근로수당시간</th>
                    <th className="border border-black bg-gray-100 p-2">통상시급</th>
                    <th className="border border-black bg-gray-100 p-2">부양가족 수</th>
                  </tr>
                  <tr>
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" step="0.1" value={editValues.nightHours} onChange={e => handleHoursChange('nightHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />시간</div>
                      ) : (
                        `${currentNightHours}시간`
                      )}
                    </td>
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" step="0.1" value={editValues.holidayHours} onChange={e => handleHoursChange('holidayHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />시간</div>
                      ) : (
                        `${currentHolidayHours}시간`
                      )}
                    </td>
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" value={editValues.hourlyWage} onChange={e => handleHourlyWageChange(Number(e.target.value))} className="w-20 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />원</div>
                      ) : (
                        `${Number(currentHourlyWage).toLocaleString()}원`
                      )}
                    </td>
                    <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1"><input type="number" value={editValues.dependents} onChange={e => setEditValues(p => ({ ...p, dependents: Number(e.target.value) }))} className="w-12 text-center bg-transparent outline-none font-bold border-b border-gray-300" />명</div>
                      ) : (
                        `${currentDependents}명`
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}

            <table className="w-full border-collapse border border-black text-sm text-center mb-4">
              <thead>
                <tr>
                  <th className="border border-black bg-gray-200 p-2" colSpan={4}>계산방법(산출식) {isFive === false && <span className="text-red-600 font-bold ml-2">(5인 미만 사업장: 가산수당 1.5배 미적용)</span>}</th>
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
                  <td className="border border-black p-2">초과근로시간 * 통상시급{isFive ? ' * 1.5' : ''}</td>
                  <td className="border border-black p-2">연장근로수당</td>
                  <td className="border border-black p-2">연장근로시간 * 통상시급{isFive ? ' * 1.5' : ''}</td>
                </tr>
                <tr>
                  <td className="border border-black p-2">야간근로수당</td>
                  <td className="border border-black p-2">{isFive ? '야간근로시간 * 통상시급 * 0.5' : '해당 없음 (5인미만)'}</td>
                  <td className="border border-black p-2">휴일근로수당</td>
                  <td className="border border-black p-2">휴일근로시간 * 통상시급{isFive ? ' * 1.5' : ''}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
