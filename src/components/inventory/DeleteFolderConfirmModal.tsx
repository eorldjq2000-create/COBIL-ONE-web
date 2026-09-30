"use client"

import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { Folder } from "@/hooks/useWarehouseDetail"
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface DeleteFolderConfirmModalProps {
  deletingFolder: Folder | null
  deleteOption: "KEEP_ITEMS" | "DELETE_ITEMS"
  setDeleteOption: (v: "KEEP_ITEMS" | "DELETE_ITEMS") => void
  onClose: () => void
  onConfirm: () => void
}

export default function DeleteFolderConfirmModal({
  deletingFolder,
  deleteOption,
  setDeleteOption,
  onClose,
  onConfirm
}: DeleteFolderConfirmModalProps) {
    const { t } = useLanguage();
  if (!deletingFolder) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95">
        <div className="p-6">
          <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-500 rounded-full flex items-center justify-center mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">{t('폴더 삭제')}</h3>
          <p className="text-neutral-600 dark:text-neutral-400 mb-6">
            <strong className="text-red-500">{deletingFolder.folder_name}</strong> {t('폴더를 삭제합니다.')}<br />
            {t('폴더 안에 있는 자재들은 어떻게 처리할까요?')}</p>
          
          <div className="space-y-3 mb-6">
            <label className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${deleteOption === 'KEEP_ITEMS' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`}>
              <input 
                type="radio" 
                name="deleteOption" 
                value="KEEP_ITEMS" 
                checked={deleteOption === 'KEEP_ITEMS'} 
                onChange={() => setDeleteOption("KEEP_ITEMS")}
                className="mt-1 w-4 h-4 text-blue-600 focus:ring-blue-500"
              />
              <div>
                <div className={`font-bold ${deleteOption === 'KEEP_ITEMS' ? 'text-blue-900 dark:text-blue-400' : 'text-neutral-900 dark:text-white'}`}>{t('폴더만 삭제 (추천)')}</div>
                <div className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{t('폴더 안에 있던 자재들은 삭제되지 않고 \'전체 자재 보기\'로 이동됩니다.')}</div>
              </div>
            </label>
            
            <label className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${deleteOption === 'DELETE_ITEMS' ? 'border-red-500 bg-red-50 dark:bg-red-900/20' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`}>
              <input 
                type="radio" 
                name="deleteOption" 
                value="DELETE_ITEMS" 
                checked={deleteOption === 'DELETE_ITEMS'} 
                onChange={() => setDeleteOption("DELETE_ITEMS")}
                className="mt-1 w-4 h-4 text-red-600 focus:ring-red-500"
              />
              <div>
                <div className={`font-bold ${deleteOption === 'DELETE_ITEMS' ? 'text-red-900 dark:text-red-400' : 'text-neutral-900 dark:text-white'}`}>{t('폴더와 자재 모두 삭제')}</div>
                <div className="text-sm text-red-500/80 dark:text-red-400/80 mt-1">{t('폴더 안에 있던 모든 자재 데이터가 함께 영구 삭제됩니다. 복구할 수 없습니다.')}</div>
              </div>
            </label>
          </div>

          <div className="flex gap-3">
            <button 
              onClick={onClose}
              className="flex-1 py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
            >
              {t('취소')}</button>
            <button 
              onClick={onConfirm}
              className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-colors shadow-lg shadow-red-500/30"
            >
              {t('삭제 실행')}</button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
