"use client"

import React from 'react'
import { useLanguage } from "@/contexts/LanguageContext";

interface PayStubDetailTableProps {
  isEditing: boolean
  editValues: any
  setEditValues: React.Dispatch<React.SetStateAction<any>>
  handleBaseSalaryChange: (val: number) => void
  currentBase: number
  currentBonus: number
  currentMeals: number
  currentPension: number
  currentHealth: number
  currentLongTermCare: number
  currentEmployment: number
  currentIncomeTax: number
  currentLocalTax: number
  currentOtherDeduction: number
  currentTaxable: number
  currentTotalPay: number
  currentTotalDeduction: number
  currentNetPay: number
  updateCalculatedTaxes: (vals: any) => any
}

export default function PayStubDetailTable({
  isEditing,
  editValues,
  setEditValues,
  handleBaseSalaryChange,
  currentBase,
  currentBonus,
  currentMeals,
  currentPension,
  currentHealth,
  currentLongTermCare,
  currentEmployment,
  currentIncomeTax,
  currentLocalTax,
  currentOtherDeduction,
  currentTaxable,
  currentTotalPay,
  currentTotalDeduction,
  currentNetPay,
  updateCalculatedTaxes
}: PayStubDetailTableProps) {
    const { t } = useLanguage();
  return (
    <table className="w-full border-collapse border border-black mb-6 text-sm text-center">
      <thead>
        <tr>
          <th className="border border-black bg-gray-200 p-2" colSpan={2}>{t('지급 내역')}</th>
          <th className="border border-black bg-gray-200 p-2" colSpan={2}>{t('공제 내역')}</th>
        </tr>
        <tr>
          <th className="border border-black bg-gray-50 p-2 w-[25%]">{t('항목')}</th>
          <th className="border border-black bg-gray-50 p-2 w-[25%]">{t('금액')}</th>
          <th className="border border-black bg-gray-50 p-2 w-[25%]">{t('항목')}</th>
          <th className="border border-black bg-gray-50 p-2 w-[25%]">{t('금액')}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="border border-black p-2 font-medium">{t('기본급')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.baseSalary} 
                onChange={e => handleBaseSalaryChange(Number(e.target.value))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentBase).toLocaleString()}원`
            )}
          </td>
          <td className="border border-black p-2 font-medium">{t('건강보험')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.health} 
                onChange={e => setEditValues(p => ({ ...p, health: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentHealth).toLocaleString()}원`
            )}
          </td>
        </tr>
        <tr>
          <td className="border border-black p-2 font-medium">{t('성과/수당')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.bonus} 
                onChange={e => setEditValues(p => updateCalculatedTaxes({ ...p, bonus: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold text-indigo-600" 
              />
            ) : (
              `${Number(currentBonus).toLocaleString()}원`
            )}
          </td>
          <td className="border border-black p-2 font-medium">{t('장기요양보험')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.longTermCare} 
                onChange={e => setEditValues(p => ({ ...p, longTermCare: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentLongTermCare).toLocaleString()}원`
            )}
          </td>
        </tr>
        <tr>
          <td className="border border-black p-2 font-medium">{t('식대')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.meals} 
                onChange={e => setEditValues(p => ({ ...p, meals: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentMeals).toLocaleString()}원`
            )}
          </td>
          <td className="border border-black p-2 font-medium">{t('국민연금')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.pension} 
                onChange={e => setEditValues(p => ({ ...p, pension: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentPension).toLocaleString()}원`
            )}
          </td>
        </tr>
        <tr>
          <td className="border border-black p-2"></td>
          <td className="border border-black p-2"></td>
          <td className="border border-black p-2 font-medium">{t('고용보험')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.employment} 
                onChange={e => setEditValues(p => ({ ...p, employment: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentEmployment).toLocaleString()}원`
            )}
          </td>
        </tr>
        <tr>
          <td className="border border-black p-2"></td>
          <td className="border border-black p-2"></td>
          <td className="border border-black p-2 font-medium">{t('소득세')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.incomeTax} 
                onChange={e => setEditValues(p => ({ ...p, incomeTax: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentIncomeTax).toLocaleString()}원`
            )}
          </td>
        </tr>
        <tr>
          <td className="border border-black p-2"></td>
          <td className="border border-black p-2"></td>
          <td className="border border-black p-2 font-medium">{t('지방소득세')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.localTax} 
                onChange={e => setEditValues(p => ({ ...p, localTax: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${Number(currentLocalTax).toLocaleString()}원`
            )}
          </td>
        </tr>
        {(currentOtherDeduction !== 0 || isEditing) && (
          <tr>
            <td className="border border-black p-2"></td>
            <td className="border border-black p-2"></td>
            <td className="border border-black p-2 font-medium">{t('기타공제(조정분)')}</td>
            <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
              {isEditing ? (
                <input 
                  type="number" 
                  value={editValues.otherDeduction} 
                  onChange={e => setEditValues(p => ({ ...p, otherDeduction: Number(e.target.value) }))} 
                  className="w-full text-right bg-transparent outline-none font-bold" 
                />
              ) : (
                `${Number(currentOtherDeduction).toLocaleString()}원`
              )}
            </td>
          </tr>
        )}
        <tr>
          <th className="border border-black bg-gray-50 p-2 font-bold">{t('과세합계')}</th>
          <td className="border border-black p-2 text-right pr-4 font-bold">{Number(currentTaxable).toLocaleString()}{t('원')}</td>
          <th className="border border-black bg-gray-50 p-2 font-bold">{t('비과세합계')}</th>
          <td className="border border-black p-2 text-right pr-4 font-bold">{Number(currentMeals).toLocaleString()}{t('원')}</td>
        </tr>
        <tr>
          <th className="border border-black bg-gray-100 p-2 font-bold">{t('지급합계')}</th>
          <td className="border border-black p-2 text-right pr-4 font-bold text-blue-700">{Number(currentTotalPay).toLocaleString()}{t('원')}</td>
          <th className="border border-black bg-gray-100 p-2 font-bold">{t('공제합계')}</th>
          <td className="border border-black p-2 text-right pr-4 font-bold text-red-600">{Number(currentTotalDeduction).toLocaleString()}{t('원')}</td>
        </tr>
        <tr>
          <th className="border border-black bg-gray-200 p-3 font-bold" colSpan={2}>{t('실지급액')}</th>
          <td className="border border-black p-3 text-right pr-4 font-bold text-lg text-indigo-700" colSpan={2}>
            {Number(currentNetPay).toLocaleString()}{t('원')}</td>
        </tr>
      </tbody>
    </table>
  )
}
