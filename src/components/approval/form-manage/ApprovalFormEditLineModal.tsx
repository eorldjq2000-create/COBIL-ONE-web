"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { FormItem } from './types';
import ModalPortal from '@/components/common/ModalPortal';

interface ApprovalFormEditLineModalProps {
  form: FormItem | null;
  onClose: () => void;
}

export function ApprovalFormEditLineModal({
  form,
  onClose,
}: ApprovalFormEditLineModalProps) {
  const { t } = useLanguage();
  const [defaultLineText, setDefaultLineText] = useState('과장 -> 부장 -> 대표');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (form) {
      setDefaultLineText(
        form.default_approval_line?.map((s: any) => s.rank || s.role_title).join(' -> ') || '과장 -> 부장 -> 대표'
      );
    }
  }, [form]);

  if (!form) return null;

  const handleUpdateApprovalLine = async () => {
    setIsSubmitting(true);
    try {
      const defaultLine = defaultLineText.split('->').map((item, idx) => ({
        stepOrder: idx + 1,
        rank: item.trim(),
        role_title: item.trim()
      }));

      const res = await fetch('/api/approval/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE',
          formId: form.id,
          payload: {
            default_approval_line: defaultLine
          }
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t('결재선 수정 실패'));

      toast.success(t('✅ 기본 결재선이 정상 업데이트되었습니다.'));
      onClose();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('결재선 수정 중 오류 발생'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 p-6 space-y-4">
        <h3 className="font-extrabold text-base text-gray-900 dark:text-white">
          ✏️ {t('기본 결재선 편집')} - {form.title}
        </h3>
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="approvalformeditlinemodal-input-1" className="font-bold text-gray-700 dark:text-gray-300 block mb-1">
              {t('기본 결재선 순서 (구분자: ->)')}
            </label>
            <input id="approvalformeditlinemodal-input-1"
              type="text"
              value={defaultLineText}
              onChange={(e) => setDefaultLineText(e.target.value)}
              placeholder="예: 과장 -> 부장 -> 대표"
              className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-mono font-bold text-indigo-600"
            />
            <p className="text-[10px] text-gray-400 mt-1">
              {t('지정한 직급 순서대로 결재 승인 라인이 자동 구성됩니다.')}
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t dark:border-neutral-800">
          <button onClick={onClose} className="px-4 py-2 bg-gray-100 text-gray-600 rounded-xl text-xs font-bold">
            {t('취소')}
          </button>
          <button
            onClick={handleUpdateApprovalLine}
            disabled={isSubmitting}
            className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold disabled:opacity-50"
          >
            {isSubmitting ? t('저장 중...') : t('결재선 업데이트')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
