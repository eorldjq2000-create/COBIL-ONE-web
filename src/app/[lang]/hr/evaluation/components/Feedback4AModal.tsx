"use client";

import React from 'react';
import { MessageSquare } from "lucide-react";
import { EmployeeEval } from '../types';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

export function Feedback4AModal({ 
  employee, 
  onClose, 
  onSave 
}: { 
  employee: EmployeeEval; 
  onClose: () => void; 
  onSave: () => void; 
}) {
    const { t } = useLanguage();
  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-2xl w-full shadow-2xl relative">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
          <MessageSquare className="w-6 h-6 text-indigo-500" /> {t('4A 면담 템플릿 (골든타임 대응)')}</h2>
        <p className="text-sm text-gray-500 mb-6">
          {t('평가 직후 30일 골든타임 이직 예방 루프입니다.')}{employee.name}{t('님에게 등급(')}{employee.proposedGrade || '미정'}{t(')을 설명할 때 아래 4가지 원칙(4A)을 반드시 준수하여 스크립트를 작성하고 공유하십시오.')}</p>
        
        <div className="space-y-4">
          <div className="p-4 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800/50 rounded-xl">
            <h4 className="font-bold text-blue-900 dark:text-blue-400 mb-1">{t('1. Acknowledgment (인정)')}</h4>
            <p className="text-xs text-blue-700 dark:text-blue-300 mb-2">{t('올해 직원이 가장 크게 기여한 사실 기반의 팩트를 먼저 구체적으로 인정하십시오.')}</p>
            <textarea className="w-full bg-white dark:bg-neutral-950 border border-blue-200 dark:border-blue-800 rounded-lg p-2 text-sm" rows={2} placeholder={t('예: 1분기 공정 불량률을 15% 단축시킨 점을 회사는 매우 높게 평가합니다.')}></textarea>
          </div>

          <div className="p-4 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800/50 rounded-xl">
            <h4 className="font-bold text-emerald-900 dark:text-emerald-400 mb-1">{t('2. Answer (투명한 답변)')}</h4>
            <p className="text-xs text-emerald-700 dark:text-emerald-300 mb-2">{t('왜 이 등급이 나왔는지 \'구조화 평가표\'를 근거로 투명하게 답변하십시오.')}</p>
            <textarea className="w-full bg-white dark:bg-neutral-950 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2 text-sm" rows={2} placeholder={t('예: 다만, 3분기 QC팀과의 소통 지연 이슈가 구조화 지표에서 미충족으로 작용하여 B등급이 배정되었습니다.')}></textarea>
          </div>

          <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/50 rounded-xl">
            <h4 className="font-bold text-amber-900 dark:text-amber-400 mb-1">{t('3. Action (행동 계획) & 4. Apology (제도적 한계 사과)')}</h4>
            <p className="text-xs text-amber-700 dark:text-amber-300 mb-2">{t('내년 S등급을 위한 행동 계획을 제안하고, 상대평가 룰의 한계(모두 S를 줄 수 없음)에 대해 진솔하게 양해를 구하십시오.')}</p>
            <textarea className="w-full bg-white dark:bg-neutral-950 border border-amber-200 dark:border-amber-800 rounded-lg p-2 text-sm" rows={2}></textarea>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-gray-100 dark:border-neutral-800">
          <button onClick={onClose} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
          <button onClick={onSave} className="px-5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-colors">{t('면담 기록 시스템 보존')}</button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
