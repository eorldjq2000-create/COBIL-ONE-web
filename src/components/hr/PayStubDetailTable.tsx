"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import PayStubSummaryRows from "./paystub/PayStubSummaryRows";
import PayStubDeductionRows from "./paystub/PayStubDeductionRows";

interface PayStubDetailTableProps {
  isEditing: boolean;
  editValues: any;
  setEditValues: React.Dispatch<React.SetStateAction<any>>;
  handleBaseSalaryChange: (val: number) => void;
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
  updateCalculatedTaxes: (vals: any) => any;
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
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="overflow-x-auto"><table className="w-full border-collapse border border-black mb-6 text-sm text-center">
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
              `${formatCurrency(Number(currentBase))}`
            )}
          </td>
          <td className="border border-black p-2 font-medium">{t('건강보험')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.health} 
                onChange={e => setEditValues((p: any) => ({ ...p, health: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${formatCurrency(Number(currentHealth))}`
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
                onChange={e => setEditValues((p: any) => updateCalculatedTaxes({ ...p, bonus: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold text-indigo-600" 
              />
            ) : (
              `${formatCurrency(Number(currentBonus))}`
            )}
          </td>
          <td className="border border-black p-2 font-medium">{t('장기요양보험')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.longTermCare} 
                onChange={e => setEditValues((p: any) => ({ ...p, longTermCare: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${formatCurrency(Number(currentLongTermCare))}`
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
                onChange={e => setEditValues((p: any) => updateCalculatedTaxes({ ...p, meals: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${formatCurrency(Number(currentMeals))}`
            )}
          </td>
          <td className="border border-black p-2 font-medium">{t('국민연금')}</td>
          <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
            {isEditing ? (
              <input 
                type="number" 
                value={editValues.pension} 
                onChange={e => setEditValues((p: any) => ({ ...p, pension: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${formatCurrency(Number(currentPension))}`
            )}
          </td>
        </tr>
        
        <PayStubDeductionRows
          isEditing={isEditing}
          editValues={editValues}
          setEditValues={setEditValues}
          currentEmployment={currentEmployment}
          currentIncomeTax={currentIncomeTax}
          currentLocalTax={currentLocalTax}
          currentOtherDeduction={currentOtherDeduction}
        />

        <PayStubSummaryRows
          currentTaxable={currentTaxable}
          currentMeals={currentMeals}
          currentTotalPay={currentTotalPay}
          currentTotalDeduction={currentTotalDeduction}
          currentNetPay={currentNetPay}
        />
      </tbody>
    </table></div>
  );
}
