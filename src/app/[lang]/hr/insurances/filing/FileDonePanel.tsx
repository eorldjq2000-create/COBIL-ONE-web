'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface FileDonePanelProps {
  unverified?: boolean;
  submitGuide?: string[] | string;
  onRecreate: () => void;
  onClose: () => void;
}

export default function FileDonePanel({
  unverified = false,
  submitGuide,
  onRecreate,
  onClose,
}: FileDonePanelProps) {
  const { t } = useLanguage();

  const guideLines: string[] = Array.isArray(submitGuide)
    ? submitGuide
    : typeof submitGuide === 'string' && submitGuide.trim().length > 0
    ? [submitGuide]
    : [
        '해당 공단 또는 홈택스 시스템에 사업장 계정으로 로그인합니다.',
        '신고 메뉴에서 해당 서식을 열고 일괄 파일 등록 화면으로 이동합니다.',
        '내려받은 파일을 첨부하고 검증 후 접수 완료합니다.',
      ];

  return (
    <div className="p-4 sm:p-6 space-y-4 text-xs">
      {/* Toast Notice */}
      <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-xl flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="font-semibold">
          {t('파일을 받았습니다. 공단 EDI 에 올린 뒤 [제출 완료로 표시]')}
        </span>
      </div>

      {/* PII Warning Box */}
      <div className="p-4 bg-rose-50 dark:bg-rose-950/20 border border-rose-300 dark:border-rose-900 rounded-xl space-y-2 text-rose-800 dark:text-rose-200">
        <div className="flex items-center gap-2 font-bold text-sm">
          <ShieldAlert className="w-4 h-4 text-rose-600" />
          <span>{t('이 파일에는 주민등록번호가 들어 있습니다')}</span>
        </div>
        <p className="text-xs leading-relaxed text-rose-700 dark:text-rose-300">
          {t('공단 EDI 또는 홈택스에 파일을 올린 뒤에는 이 PC의 내려받기 폴더에서 파일을 지우세요.')}
        </p>
      </div>

      {/* Unverified Warning if applicable */}
      {unverified && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-xl flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span className="font-medium">
            {t('참고용 서식 — 올리기 전 공단 양식과 열을 확인하세요')}
          </span>
        </div>
      )}

      {/* 3-Step Submit Guide */}
      <div className="p-4 bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 rounded-xl space-y-2">
        <h4 className="font-bold text-neutral-800 dark:text-neutral-200">
          {t('올리는 곳 안내')}
        </h4>
        <ol className="space-y-1.5 list-decimal list-inside text-neutral-700 dark:text-neutral-300 leading-relaxed">
          {guideLines.map((step, idx) => (
            <li key={idx} className="font-medium">
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Bottom Actions */}
      <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRecreate}
            className="min-h-[44px] px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold rounded-xl flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('같은 묶음 다시 만들기')}</span>
          </button>
          <span className="text-[11px] text-neutral-400">
            ({t('주민등록번호를 다시 입력해야 합니다')})
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl"
        >
          {t('닫기')}
        </button>
      </div>
    </div>
  );
}
