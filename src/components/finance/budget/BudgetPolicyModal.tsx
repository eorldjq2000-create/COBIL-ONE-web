"use client";

import React, { useState, useEffect } from 'react';
import { X, Settings, Check } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BudgetPolicyData } from '@/hooks/useBudgetControl';
import ModalPortal from '@/components/common/ModalPortal';
import { findAccount } from '@/lib/finance/accountChart';

interface BudgetPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  policyData: BudgetPolicyData | null;
  onSave: (payload: { controlled_accounts: string[]; quick_expense: { single_max: number; monthly_max: number } }) => Promise<boolean>;
  isSubmitting: boolean;
}

const EXPENSE_ACCOUNT_CODES = [
  '811', '812', '813', '814', '815', '820', '822', '826', '830', '831', '833', '848',
  '801', '806', '817', '818', '819', '835'
];

export default function BudgetPolicyModal({
  isOpen, onClose, policyData, onSave, isSubmitting,
}: BudgetPolicyModalProps) {
  const { t } = useLanguage();
  const [controlled, setControlled] = useState<string[]>([]);
  const [singleMax, setSingleMax] = useState<number>(50000);
  const [monthlyMax, setMonthlyMax] = useState<number>(300000);

  useEffect(() => {
    if (policyData?.policy) {
      setControlled(policyData.policy.controlled_accounts || []);
      setSingleMax(policyData.policy.quick_expense?.single_max ?? 50000);
      setMonthlyMax(policyData.policy.quick_expense?.monthly_max ?? 300000);
    }
  }, [policyData]);

  if (!isOpen) return null;

  const toggleAccount = (code: string) => {
    setControlled(prev => prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      controlled_accounts: controlled,
      quick_expense: { single_max: Math.max(0, Number(singleMax) || 0), monthly_max: Math.max(0, Number(monthlyMax) || 0) },
    });
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-xl shadow-2xl space-y-5 text-neutral-800 dark:text-neutral-100">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-indigo-500" />
            <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">{t('예산 설정')}</h3>
            {policyData?.policy.is_default && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 font-medium">
                {t('기본값 사용 중')}
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200" aria-label={t('닫기')}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 text-xs">
          <div>
            <div className="font-bold mb-1 text-neutral-900 dark:text-neutral-100">
              {t('예산 계정 (켠 계정만 집행률·경고·차단에 씁니다)')}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2 max-h-56 overflow-y-auto p-1 border border-neutral-100 dark:border-neutral-800 rounded-xl">
              {EXPENSE_ACCOUNT_CODES.map((code) => {
                const acct = findAccount(code);
                const isChecked = controlled.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleAccount(code)}
                    className={`flex items-center gap-2 p-2 rounded-lg text-left transition border ${
                      isChecked
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'bg-neutral-50 dark:bg-neutral-800/40 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    <div className={`w-4 h-4 rounded flex items-center justify-center text-xs ${
                      isChecked ? 'bg-indigo-600 text-white' : 'border border-neutral-300 dark:border-neutral-600'
                    }`}>
                      {isChecked && <Check className="w-3 h-3" />}
                    </div>
                    <span className="truncate">{code} {acct?.name || code}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div className="font-bold text-neutral-900 dark:text-neutral-100">
              {t('간이지출 (결재 없이 바로 등록되는 기준)')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-neutral-500 mb-1">{t('건당')}</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={singleMax}
                    onChange={(e) => setSingleMax(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                  <span className="text-neutral-500 shrink-0">{t('원 이하')}</span>
                </div>
              </div>
              <div>
                <label className="block text-neutral-500 mb-1">{t('1인 월')}</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={monthlyMax}
                    onChange={(e) => setMonthlyMax(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                  <span className="text-neutral-500 shrink-0">{t('원 이하')}</span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-neutral-400">
              {t('0으로 두면 모든 간이지출이 결재로 올라갑니다.')}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 rounded-xl hover:bg-neutral-200 dark:hover:bg-neutral-700"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs disabled:opacity-50"
            >
              {isSubmitting ? t('저장 중...') : t('저장')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
