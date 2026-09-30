"use client";

import React from 'react';
import { Euro, AlertOctagon } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

export function JobCreationModal({ 
  onClose, 
  onCreate 
}: { 
  onClose: () => void; 
  onCreate: (e: React.FormEvent) => void; 
}) {
    const { t } = useLanguage();
  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-lg w-full shadow-2xl relative">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{t('신규 공고 개설 (규제 검증)')}</h2>
        <p className="text-sm text-indigo-600 dark:text-indigo-400 font-semibold mb-6 flex items-center gap-1">
          <Euro className="w-4 h-4" /> {t('EU 임금 투명성 지침 (Pay Transparency) 적용 모드')}</p>
        
        <form onSubmit={onCreate} className="space-y-4">
          <div>
            <label htmlFor="jobcreationmodal-input-1" className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('포지션명')}</label>
            <input id="jobcreationmodal-input-1" type="text" required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 시니어 백엔드 개발자')} />
          </div>
          
          <div className="p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-800 rounded-xl">
            <label htmlFor="jobcreationmodal-minPay-101" className="block text-sm font-bold text-indigo-900 dark:text-indigo-300 mb-3 flex items-center gap-2">
              <AlertOctagon className="w-4 h-4" /> {t('필수: 합리적인(Realistic) 급여 밴드 명시')}</label>
            <div className="flex items-center gap-2">
              <input id="jobcreationmodal-minPay-101" type="number" name="minPay" className="w-full bg-white dark:bg-neutral-950 border border-indigo-200 dark:border-indigo-800 rounded-lg px-3 py-2 text-sm" placeholder={t('최소 연봉 (만원)')} />
              <span className="text-gray-500">~</span>
              <input type="number" name="maxPay" className="w-full bg-white dark:bg-neutral-950 border border-indigo-200 dark:border-indigo-800 rounded-lg px-3 py-2 text-sm" placeholder={t('최대 연봉 (만원)')} />
            </div>
            <p className="text-xs text-indigo-500 mt-2">{t('* 이 항목을 비워두면 법적 규제에 의해 공고 발행 버튼이 잠금 해제되지 않습니다.')}</p>
          </div>

          <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-gray-100 dark:border-neutral-800">
            <button type="button" onClick={onClose} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
            <button type="submit" className="px-5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-colors">{t('검증 후 발행')}</button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
