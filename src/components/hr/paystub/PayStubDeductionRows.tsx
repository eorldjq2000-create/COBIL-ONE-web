"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";

interface PayStubDeductionRowsProps {
  isEditing: boolean;
  editValues: any;
  setEditValues: React.Dispatch<React.SetStateAction<any>>;
  currentEmployment: number;
  currentIncomeTax: number;
  currentLocalTax: number;
  currentOtherDeduction: number;
}

export default function PayStubDeductionRows({
  isEditing,
  editValues,
  setEditValues,
  currentEmployment,
  currentIncomeTax,
  currentLocalTax,
  currentOtherDeduction,
}: PayStubDeductionRowsProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <>
      <tr>
        <td className="border border-black p-2"></td>
        <td className="border border-black p-2"></td>
        <td className="border border-black p-2 font-medium">{t('고용보험')}</td>
        <td className={`border border-black p-2 text-right pr-4 ${isEditing ? 'bg-yellow-50' : ''}`}>
          {isEditing ? (
            <input 
              type="number" 
              value={editValues.employment} 
              onChange={e => setEditValues((p: any) => ({ ...p, employment: Number(e.target.value) }))} 
              className="w-full text-right bg-transparent outline-none font-bold" 
            />
          ) : (
            `${formatCurrency(Number(currentEmployment))}`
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
              onChange={e => setEditValues((p: any) => ({ ...p, incomeTax: Number(e.target.value) }))} 
              className="w-full text-right bg-transparent outline-none font-bold" 
            />
          ) : (
            `${formatCurrency(Number(currentIncomeTax))}`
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
              onChange={e => setEditValues((p: any) => ({ ...p, localTax: Number(e.target.value) }))} 
              className="w-full text-right bg-transparent outline-none font-bold" 
            />
          ) : (
            `${formatCurrency(Number(currentLocalTax))}`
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
                onChange={e => setEditValues((p: any) => ({ ...p, otherDeduction: Number(e.target.value) }))} 
                className="w-full text-right bg-transparent outline-none font-bold" 
              />
            ) : (
              `${formatCurrency(Number(currentOtherDeduction))}`
            )}
          </td>
        </tr>
      )}
    </>
  );
}
