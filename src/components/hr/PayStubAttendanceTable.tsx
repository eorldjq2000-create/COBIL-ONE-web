"use client"

import React from 'react'
import { useLanguage } from "@/contexts/LanguageContext";

interface PayStubAttendanceTableProps {
  isEditing: boolean
  editValues: any
  setEditValues: React.Dispatch<React.SetStateAction<any>>
  handleHoursChange: (field: 'overtimeHours' | 'extendedHours' | 'nightHours' | 'holidayHours', val: number) => void
  handleHourlyWageChange: (val: number) => void
  currentWorkingDays: number
  currentTotalWorkingHours: number
  currentOvertimeHours: number
  currentExtendedHours: number
  currentNightHours: number
  currentHolidayHours: number
  currentHourlyWage: number
  currentDependents: number
}

export default function PayStubAttendanceTable({
  isEditing,
  editValues,
  setEditValues,
  handleHoursChange,
  handleHourlyWageChange,
  currentWorkingDays,
  currentTotalWorkingHours,
  currentOvertimeHours,
  currentExtendedHours,
  currentNightHours,
  currentHolidayHours,
  currentHourlyWage,
  currentDependents
}: PayStubAttendanceTableProps) {
    const { t, formatCurrency } = useLanguage();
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
                <input 
                  type="number" 
                  value={editValues.workingDays} 
                  onChange={e => setEditValues((p: any) => ({ ...p, workingDays: Number(e.target.value) }))} 
                  className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300" 
                />{t('일')}</div>
            ) : (
              `${currentWorkingDays}일`
            )}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input 
                  type="number" 
                  step="0.1" 
                  value={editValues.totalWorkingHours} 
                  onChange={e => setEditValues((p: any) => ({ ...p, totalWorkingHours: Number(e.target.value) }))} 
                  className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300" 
                />{t('시간')}</div>
            ) : (
              `${currentTotalWorkingHours}시간`
            )}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input 
                  type="number" 
                  step="0.1" 
                  value={editValues.overtimeHours} 
                  onChange={e => handleHoursChange('overtimeHours', Number(e.target.value))} 
                  className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" 
                />{t('시간')}</div>
            ) : (
              `${currentOvertimeHours}시간`
            )}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input 
                  type="number" 
                  step="0.1" 
                  value={editValues.extendedHours} 
                  onChange={e => handleHoursChange('extendedHours', Number(e.target.value))} 
                  className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" 
                />{t('시간')}</div>
            ) : (
              `${currentExtendedHours}시간`
            )}
          </td>
        </tr>
        <tr>
          <th className="border border-black bg-gray-100 p-2">{t('야간근로수당시간')}</th>
          <th className="border border-black bg-gray-100 p-2">{t('휴일근로수당시간')}</th>
          <th className="border border-black bg-gray-100 p-2">{t('통상시급')}</th>
          <th className="border border-black bg-gray-100 p-2">{t('부양가족 수')}</th>
        </tr>
        <tr>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input 
                  type="number" 
                  step="0.1" 
                  value={editValues.nightHours} 
                  onChange={e => handleHoursChange('nightHours', Number(e.target.value))} 
                  className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" 
                />{t('시간')}</div>
            ) : (
              `${currentNightHours}시간`
            )}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input 
                  type="number" 
                  step="0.1" 
                  value={editValues.holidayHours} 
                  onChange={e => handleHoursChange('holidayHours', Number(e.target.value))} 
                  className="w-16 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" 
                />{t('시간')}</div>
            ) : (
              `${currentHolidayHours}시간`
            )}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input 
                  type="number" 
                  value={editValues.hourlyWage} 
                  onChange={e => handleHourlyWageChange(Number(e.target.value))} 
                  className="w-20 text-center bg-transparent outline-none font-bold border-b border-gray-300 text-indigo-600" 
                />{t('원')}</div>
            ) : (
              `${formatCurrency(Number(currentHourlyWage))}`
            )}
          </td>
          <td className={`border border-black p-2 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <div className="flex items-center justify-center gap-1">
                <input 
                  type="number" 
                  value={editValues.dependents} 
                  onChange={e => setEditValues((p: any) => ({ ...p, dependents: Number(e.target.value) }))} 
                  className="w-12 text-center bg-transparent outline-none font-bold border-b border-gray-300" 
                />{t('명')}</div>
            ) : (
              `${currentDependents}명`
            )}
          </td>
        </tr>
      </tbody>
    </table>
  )
}
