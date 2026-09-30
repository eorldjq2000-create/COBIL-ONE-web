"use client"

import { Printer } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface PrintOptionModalProps {
  isOpen: boolean
  onClose: () => void
  printSelectedList: string
  setPrintSelectedList: (val: string) => void
  lists: { list_id: string; list_name: string }[]
  handlePrint: () => void
}

export default function PrintOptionModal({
  isOpen,
  onClose,
  printSelectedList,
  setPrintSelectedList,
  lists,
  handlePrint
}: PrintOptionModalProps) {
    const { t } = useLanguage();
  if (!isOpen) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30">
          <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Printer className="w-5 h-5 text-blue-500" />
            {t('창고 자재대장 인쇄 선택')}</h3>
        </div>
        
        <div className="p-6 space-y-4">
          <div>
            <label htmlFor="printoptionmodal-select-1" className="block text-sm font-bold text-neutral-750 dark:text-neutral-300 mb-2">
              {t('인쇄할 창고 대상')}</label>
            <select id="printoptionmodal-select-1" 
              value={printSelectedList} 
              onChange={e => setPrintSelectedList(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors font-bold text-neutral-850 dark:text-neutral-100"
            >
              <option value="all">{t('전체 창고 자재대장 통합 인쇄')}</option>
              {lists.map(list => (
                <option key={list.list_id} value={list.list_id}>{list.list_name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
          <button 
            onClick={onClose}
            className="flex-1 py-3 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors text-xs"
          >
            {t('취소')}</button>
          <button 
            onClick={handlePrint}
            className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors shadow-lg shadow-blue-500/20 text-xs"
          >
            {t('인쇄 실행')}</button>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
