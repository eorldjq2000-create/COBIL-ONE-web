"use client"

import React from 'react'
import { useLanguage } from "@/contexts/LanguageContext";
import { calcMonthlyIncomeTax, computeTaxablePay } from "@/lib/payroll/incomeTax";

interface PayStubAttendanceTableProps {
  isEditing: boolean; editValues: any; setEditValues: React.Dispatch<React.SetStateAction<any>>;
  handleHoursChange: (field: 'overtimeHours' | 'extendedHours' | 'nightHours' | 'holidayHours', val: number) => void;
  handleHourlyWageChange: (val: number) => void;
  currentWorkingDays: number; currentTotalWorkingHours: number; currentOvertimeHours: number;
  currentExtendedHours: number; currentNightHours: number; currentHolidayHours: number;
  currentHourlyWage: number; currentDependents: number;
  currentChildren8to20?: number; currentWithholdingRate?: number;
}

export default function PayStubAttendanceTable({
  isEditing, editValues, setEditValues, handleHoursChange, handleHourlyWageChange,
  currentWorkingDays, currentTotalWorkingHours, currentOvertimeHours, currentExtendedHours,
  currentNightHours, currentHolidayHours, currentHourlyWage, currentDependents,
  currentChildren8to20, currentWithholdingRate,
}: PayStubAttendanceTableProps) {
  const { t, formatCurrency } = useLanguage();

  const handleTaxFieldChange = (field: 'dependents' | 'children8to20' | 'withholdingRate', val: number) => {
    setEditValues((prev: any) => {
      const next = { ...prev, [field]: val };
      const { incomeTax, localTax } = calcMonthlyIncomeTax({
        monthlyTaxablePay: computeTaxablePay(next),
        dependents: next.dependents,
        children8to20: next.children8to20,
        withholdingRate: next.withholdingRate,
      });
      return { ...next, incomeTax, localTax };
    });
  };

  const displayChildren = currentChildren8to20 !== undefined ? currentChildren8to20 : (editValues?.children8to20 ?? 0);
  const displayRate = currentWithholdingRate !== undefined ? currentWithholdingRate : (editValues?.withholdingRate ?? 100);

  return (
    <table className="w-full border-collapse border border-black mb-6 text-sm text-center">
      <tbody>
        <tr>
          <th className="border border-black bg-gray-100 p-2 w-[25%]">{t('근로일수')}</th>
          <th className="border border-black bg-gray-100 p-2 w-[25%]">{t('총 근로시간')}</th>
          <th className="border border-black bg-gray-100 p-2 w-[25%]">{t('초과근로수당시간')}</th>
          <th className="border border-black bg-gray-100 p-2 w-[25%]">{t('연장근로수당시간')}</th>
        </tr>
        <tr>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input type="number" value={editValues.workingDays} onChange={e => setEditValues((p: any) => ({ ...p, workingDays: Number(e.target.value) }))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300" />{t('일')}
              </div>
            ) : `${currentWorkingDays}일`}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input type="number" step="0.1" value={editValues.totalWorkingHours} onChange={e => setEditValues((p: any) => ({ ...p, totalWorkingHours: Number(e.target.value) }))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300" />{t('시간')}
              </div>
            ) : `${currentTotalWorkingHours}시간`}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input type="number" step="0.1" value={editValues.overtimeHours} onChange={e => handleHoursChange('overtimeHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />{t('시간')}
              </div>
            ) : `${currentOvertimeHours}시간`}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input type="number" step="0.1" value={editValues.extendedHours} onChange={e => handleHoursChange('extendedHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />{t('시간')}
              </div>
            ) : `${currentExtendedHours}시간`}
          </td>
        </tr>
        <tr>
          <th className="border border-black bg-gray-100 p-2">{t('야간근로수당시간')}</th>
          <th className="border border-black bg-gray-100 p-2">{t('휴일근로수당시간')}</th>
          <th className="border border-black bg-gray-100 p-2">{t('통상시급')}</th>
          <th className="border border-black bg-gray-100 p-2">{t('공제대상가족(자녀·세율)')}</th>
        </tr>
        <tr>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input type="number" step="0.1" value={editValues.nightHours} onChange={e => handleHoursChange('nightHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />{t('시간')}
              </div>
            ) : `${currentNightHours}시간`}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input type="number" step="0.1" value={editValues.holidayHours} onChange={e => handleHoursChange('holidayHours', Number(e.target.value))} className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />{t('시간')}
              </div>
            ) : `${currentHolidayHours}시간`}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input type="number" value={editValues.hourlyWage} onChange={e => handleHourlyWageChange(Number(e.target.value))} className="w-20 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" />{t('원')}
              </div>
            ) : `${formatCurrency(Number(currentHourlyWage))}`}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex flex-col items-center justify-center gap-1 text-xs">
                <div className="flex items-center justify-center gap-1">
                  <span className="text-[11px] text-gray-500">{t('가족')}</span>
                  <input type="number" min="1" value={editValues.dependents} onChange={e => handleTaxFieldChange('dependents', Number(e.target.value))} className="w-10 text-center bg-transparent outline-none font-bold border-b border-gray-300" />{t('명')}
                </div>
                <div className="flex items-center justify-center gap-1">
                  <span className="text-[11px] text-gray-500">{t('8~20세 자녀')}</span>
                  <input type="number" min="0" max="20" value={editValues.children8to20 ?? 0} onChange={e => handleTaxFieldChange('children8to20', Number(e.target.value))} className="w-10 text-center bg-transparent outline-none font-bold border-b border-gray-300" />{t('명')}
                </div>
                <div className="flex items-center justify-center gap-1">
                  <span className="text-[11px] text-gray-500">{t('원천징수 비율')}</span>
                  <select value={editValues.withholdingRate ?? 100} onChange={e => handleTaxFieldChange('withholdingRate', Number(e.target.value))} className="text-xs bg-transparent border border-gray-300 rounded px-1 py-0.5 font-bold">
                    <option value={80}>80%</option>
                    <option value={100}>100%</option>
                    <option value={120}>120%</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="text-xs">
                <span>{currentDependents}명</span>
                {Boolean(displayChildren) && <span className="text-gray-500 ml-1">({t('8~20세 자녀')} {displayChildren}명)</span>}
                {Boolean(displayRate && displayRate !== 100) && <span className="text-indigo-600 font-semibold ml-1">[{displayRate}%]</span>}
              </div>
            )}
          </td>
        </tr>
      </tbody>
    </table>
  )
}
