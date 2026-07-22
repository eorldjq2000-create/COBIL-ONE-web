"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";

interface ModuleGuardModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ModuleGuardModal({ isOpen, onConfirm, onCancel }: ModuleGuardModalProps) {
    const { t } = useLanguage();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-md p-6 border border-neutral-200 dark:border-neutral-800">
        <h3 className="text-xl font-bold text-red-600 dark:text-red-500 mb-4">{t('⚠️ 유예 기간 경과 안내')}</h3>
        <p className="text-neutral-700 dark:text-neutral-300 text-sm leading-relaxed mb-6">
          {t('현재 모듈 활성화 유예 기간(7일)이 경과했습니다.')}<br/><br/>
          {t('지금 진행하시면 해당 모듈의')}<strong>{t('실질적 이용이 시작')}</strong>{t('되며, 향후 중도 해지 시 약관에 따른')}<strong>{t('위약금이 발생')}</strong>{t('할 수 있습니다. 계속 진행하시겠습니까?')}</p>
        <div className="flex items-center gap-3">
          <button 
            onClick={onCancel}
            className="flex-1 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
          >
            {t('취소')}</button>
          <button 
            onClick={onConfirm}
            className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-colors"
          >
            {t('동의 및 계속하기')}</button>
        </div>
      </div>
    </div>
  );
}
