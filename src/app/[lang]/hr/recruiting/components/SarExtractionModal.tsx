"use client";

import React from 'react';
import { Search, FileText, BrainCircuit, Download } from "lucide-react";
import { Candidate } from '@/hooks/useRecruitingAts';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

export function SarExtractionModal({ 
  candidate, 
  onClose, 
  onExtract 
}: { 
  candidate: Candidate; 
  onClose: () => void; 
  onExtract: (cand: Candidate) => void; 
}) {
  const { t } = useLanguage();
  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-xl w-full shadow-2xl relative">
        <div className="flex justify-between items-start mb-6">
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Search className="w-5 h-5 text-emerald-500" /> {t('정보주체 열람(SAR) 패키지')}</h2>
            <p className="text-sm text-gray-500 mt-1">{candidate.name} {t('지원자의 식별 데이터 원장')}</p>
          </div>
        </div>

        <div className="space-y-4 mb-6">
          <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 rounded-xl border border-gray-200 dark:border-neutral-700">
            <h4 className="text-xs font-bold text-gray-400 mb-2 uppercase tracking-wider">{t('이력서 및 수집 정보')}</h4>
            <div className="flex items-center justify-between text-sm text-gray-700 dark:text-gray-300">
              <span className="flex items-center gap-2"><FileText className="w-4 h-4 text-blue-500" /> {t('원본 이력서.pdf')}</span>
              <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full font-bold">{t('포함됨')}</span>
            </div>
          </div>

          <div className="p-4 bg-indigo-50 dark:bg-indigo-900/10 rounded-xl border border-indigo-200 dark:border-indigo-800/50">
            <h4 className="text-xs font-bold text-indigo-400 mb-2 uppercase tracking-wider flex items-center gap-1">
              <BrainCircuit className="w-3 h-3" /> {t('AI 평가 원장 (설명 가능한 AI)')}</h4>
            <p className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed font-mono bg-white/50 dark:bg-neutral-950/50 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30">
              {candidate.aiDecisionLog || 'AI 평가 기록이 없습니다.'}
            </p>
            <p className="text-xs text-indigo-500 mt-2">{t('* 지원자가 AI 평가 결과에 대한 근거를 요구할 때 즉각 소명할 수 있는 백업 원장입니다.')}</p>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-neutral-800">
          <button onClick={onClose} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('닫기')}</button>
          <button onClick={() => onExtract(candidate)} className="px-5 py-2 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl font-bold shadow-md flex items-center gap-2 transition-colors">
            <Download className="w-4 h-4" /> {t('통합 규제 패키지 추출 (ZIP)')}</button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
