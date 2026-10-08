'use client';

import React, { useState, useEffect } from 'react';
import { X, Lock, AlertCircle } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { validateDeductionFormValues } from './yearEndView.logic';

interface DeductionFormProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onSave: (data: { dependents_count: number; children_8_20: number }) => Promise<boolean>;
  readonly employeeName: string;
  readonly initialDependents?: number;
  readonly initialChildren?: number;
}

export default function DeductionForm({
  isOpen,
  onClose,
  onSave,
  employeeName,
  initialDependents = 1,
  initialChildren = 0,
}: DeductionFormProps) {
  const { t } = useLanguage();
  const [dependents, setDependents] = useState<string>(String(initialDependents));
  const [children, setChildren] = useState<string>(String(initialChildren));
  const [errors, setErrors] = useState<{ dependents_count?: string; children_8_20?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDependents(String(initialDependents));
      setChildren(String(initialChildren));
      setErrors({});
      setIsSubmitting(false);
    }
  }, [isOpen, initialDependents, initialChildren]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = validateDeductionFormValues({ dependents_count: dependents, children_8_20: children });
    if (!val.isValid || !val.parsed) {
      setErrors(val.errors);
      return;
    }
    setErrors({});
    setIsSubmitting(true);
    const ok = await onSave(val.parsed);
    setIsSubmitting(false);
    if (ok) onClose();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <div className="w-full max-w-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800">
            <div>
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                {t('소득·세액 공제 기본 항목 입력')}
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                {employeeName} {t('직원의 연말정산 인적공제 기준을 설정합니다.')}
              </p>
            </div>
            <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-600 rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
            <div className="p-3 bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/50 dark:border-blue-900/30 rounded-xl flex items-start gap-2 text-blue-700 dark:text-blue-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{t('2026 귀속 기본 공제 항목(본인 포함 부양가족, 8~20세 자녀)만 입력 가능합니다.')}</span>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="input-dep-count" className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                  {t('기본공제 인원 (본인 포함, 1인당 150만원)')}
                </label>
                <input
                  id="input-dep-count"
                  type="number"
                  min="1"
                  max="20"
                  value={dependents}
                  onChange={(e) => setDependents(e.target.value)}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl outline-none focus:border-blue-500 font-semibold"
                />
                {errors.dependents_count && (
                  <p className="text-red-500 text-[11px] mt-1">{errors.dependents_count}</p>
                )}
              </div>

              <div>
                <label htmlFor="input-child-count" className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                  {t('8~20세 자녀 수 (자녀세액공제 대상)')}
                </label>
                <input
                  id="input-child-count"
                  type="number"
                  min="0"
                  value={children}
                  onChange={(e) => setChildren(e.target.value)}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl outline-none focus:border-blue-500 font-semibold"
                />
                {errors.children_8_20 && (
                  <p className="text-red-500 text-[11px] mt-1">{errors.children_8_20}</p>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
              <span className="font-bold text-neutral-400 block">{t('추가 공제 항목 (이번 범위 밖 — 추후 지원 예정)')}</span>
              <div className="grid grid-cols-2 gap-2 text-neutral-400">
                {[
                  '의료비 세액공제',
                  '교육비 세액공제',
                  '기부금 세액공제',
                  '신용카드 등 소득공제',
                  '주택자금 소득공제',
                  '연금계좌 세액공제',
                  '월세액 세액공제',
                ].map((name) => (
                  <div key={name} className="flex items-center justify-between p-2 bg-neutral-100/70 dark:bg-neutral-950/60 rounded-lg border border-dashed border-neutral-200 dark:border-neutral-800">
                    <span>{name}</span>
                    <span className="text-[10px] flex items-center gap-1 text-neutral-400 font-medium">
                      <Lock className="w-3 h-3" />
                      {t('범위 밖')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl disabled:opacity-50"
              >
                {isSubmitting ? t('저장 중...') : t('공제 저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
