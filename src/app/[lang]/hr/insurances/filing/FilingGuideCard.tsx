'use client';

import React, { useState, useEffect } from 'react';
import { Info, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { g1DismissKey } from './insuranceGuideText.logic';

export default function FilingGuideCard() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const company_code = appUser?.company_code || 'default';
  const dismissKey = g1DismissKey(company_code);

  const [dismissed, setDismissed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && localStorage.getItem(dismissKey) === '1') {
        setDismissed(true);
      }
    } catch {
      // LocalStorage access errors are ignored
    }
  }, [dismissKey]);

  const handleDismiss = () => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(dismissKey, '1');
      }
    } catch {
      // LocalStorage access errors are ignored
    }
    setDismissed(true);
    setHelpOpen(false);
  };

  if (dismissed && !helpOpen) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          aria-label={t('주민등록번호 안내')}
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-600 dark:text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
        >
          <Info className="w-4 h-4 text-blue-500" />
          <span>{t('주민등록번호 안내')}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/60 rounded-2xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
            {t('직원 주민등록번호 처리 안내')}
          </h3>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t('닫기')}
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg hover:bg-blue-100/50 dark:hover:bg-blue-900/40 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3">
        <div className="space-y-1">
          <h4 className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
            {t('직원 주민등록번호 처리 안내')}
          </h4>
          <ul className="space-y-1 pl-4 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed list-disc">
            <li>{t('코빌원은 직원 주민등록번호를 저장하지 않습니다(개인정보 보호).')}</li>
            <li>{t('신고 파일을 만들 때만 대상자 주민등록번호(외국인은 외국인등록번호)를 입력하고, 파일을 내려받으면 바로 지워집니다.')}</li>
            <li>{t('준비물: 이번 신고 대상자의 주민등록번호(직원 본인 확인 또는 입사 서류).')}</li>
          </ul>
        </div>

        <div className="space-y-1">
          <h4 className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
            {t('저장하지 않습니다 · 창을 닫으면 지워집니다 · 이 창은 다른 사람이 보지 않는 곳에서 입력하세요')}
          </h4>
          <ul className="space-y-1 pl-4 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed list-disc">
            <li>{t('왜 저장하지 않나요? 개인정보 보호를 위해 주민등록번호(외국인은 외국인등록번호)를 서버나 브라우저에 보관하지 않습니다.')}</li>
            <li>{t('보관 시 암호화·관리 의무와 유출 위험이 생겨, 신고 파일 생성에 필요한 순간에만 입력받고 즉시 파기합니다.')}</li>
          </ul>
        </div>

        <div className="space-y-1">
          <h4 className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
            {t('신고 파일 내려받기 완료 안내')}
          </h4>
          <ul className="space-y-1 pl-4 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed list-disc">
            <li>{t('이 파일에는 주민등록번호(외국인은 외국인등록번호)가 들어 있습니다.')}</li>
            <li>{t('공단 EDI 또는 홈택스에 파일을 올린 뒤에는 이 PC의 내려받기 폴더에서 파일을 지우세요.')}</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
