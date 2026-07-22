"use client"

import React from 'react'
import { X, Printer, Download, Edit, Save } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";

interface PayStubHeaderProps {
  isEditing: boolean
  setIsEditing: (v: boolean) => void
  handleSave: () => void
  handlePrint: () => void
  handleExcel: () => void
  onClose: () => void
}

export default function PayStubHeader({
  isEditing,
  setIsEditing,
  handleSave,
  handlePrint,
  handleExcel,
  onClose
}: PayStubHeaderProps) {
    const { t } = useLanguage();
  return (
    <div className="flex items-center justify-between p-4 border-b">
      <h2 className="font-bold text-lg text-gray-800">{t('급여명세서 뷰어')}</h2>
      <div className="flex gap-2">
        {isEditing ? (
          <button 
            onClick={handleSave} 
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-sm font-semibold transition shadow-sm"
          >
            <Save className="w-4 h-4" /> {t('저장')}</button>
        ) : (
          <button 
            onClick={() => setIsEditing(true)} 
            className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white rounded text-sm font-semibold transition shadow-sm"
          >
            <Edit className="w-4 h-4" /> {t('명세서 직접수정')}</button>
        )}
        
        {!isEditing && (
          <>
            <button 
              onClick={handlePrint} 
              className="flex items-center gap-1 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-sm font-medium transition"
            >
              <Printer className="w-4 h-4" /> {t('인쇄')}</button>
            <button 
              onClick={handleExcel} 
              className="flex items-center gap-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-sm font-medium transition"
            >
              <Download className="w-4 h-4" /> {t('엑셀 저장')}</button>
          </>
        )}
        {isEditing && (
          <button 
            onClick={() => setIsEditing(false)} 
            className="px-3 py-1.5 border hover:bg-gray-50 rounded text-sm font-medium"
          >
            {t('취소')}</button>
        )}
        <button 
          onClick={onClose} 
          className="p-1.5 hover:bg-gray-100 rounded text-gray-500 ml-2"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  )
}
