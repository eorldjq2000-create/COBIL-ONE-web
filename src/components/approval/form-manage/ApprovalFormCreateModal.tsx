"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface ApprovalFormCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function ApprovalFormCreateModal({
  isOpen,
  onClose,
  onSuccess,
}: ApprovalFormCreateModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [formTitle, setFormTitle] = useState('');
  const [docType, setDocType] = useState('기안서');
  const [formDesc, setFormDesc] = useState('');
  const [defaultLineText, setDefaultLineText] = useState('과장 -> 부장 -> 대표');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleCreateForm = async () => {
    if (!formTitle.trim()) {
      toast.error(t('양식 제목을 입력해주세요.'));
      return;
    }
    setIsSubmitting(true);

    try {
      const res = await v2AuthFetch('/api/v2/r/approval-definitions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-company-id': appUser?.company_code || '',
        },
        body: JSON.stringify({
          code: formTitle.trim(),
          version_no: 1,
          document_type: docType,
          condition_snapshot: {
            title: formTitle.trim(),
            desc: formDesc || `${formTitle} 기본 결재 양식`,
            is_active: true,
          },
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t('양식 생성 실패'));

      const definitionId = json.id || json.result?.id;
      if (definitionId && defaultLineText.trim()) {
        const steps = defaultLineText.split('->').map((item, idx) => ({
          definition_id: definitionId,
          step_no: idx + 1,
          parallel_group: null,
          completion_rule: 'ALL' as const,
          quorum_count: null,
          approver_rule: {
            type: 'ROLE' as const,
            role_code: item.trim(),
          },
          allow_counter_approval: false,
        }));

        for (const step of steps) {
          await v2AuthFetch('/api/v2/r/approval-definition-steps', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-company-id': appUser?.company_code || '',
            },
            body: JSON.stringify(step),
          }).catch((e) => console.error('Step create error:', e));
        }
      }

      toast.success(t('🎉 신규 결재 양식이 등록되었습니다!'));
      onSuccess?.();
      onClose();
      setFormTitle('');
      setFormDesc('');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('양식 등록 실패'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
        <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 p-6 space-y-4">
          <h3 className="font-extrabold text-base text-gray-900 dark:text-white">✨ {t('신규 결재 양식 추가')}</h3>
          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="approvalformcreatemodal-input-1" className="font-bold text-gray-700 dark:text-gray-300 block mb-1">
                {t('양식 제목')}
              </label>
              <input
                id="approvalformcreatemodal-input-1"
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="예: 프로젝트 지출 품의서"
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-bold"
              />
            </div>
            <div>
              <label htmlFor="approvalformcreatemodal-select-2" className="font-bold text-gray-700 dark:text-gray-300 block mb-1">
                {t('문서 유형')}
              </label>
              <select
                id="approvalformcreatemodal-select-2"
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-bold"
              >
                <option value="기안서">{t('기안서')}</option>
                <option value="지출결의서">{t('지출결의서')}</option>
                <option value="휴가신청서">{t('휴가신청서')}</option>
                <option value="계약승인요청">{t('계약승인요청')}</option>
                <option value="업무보고서">{t('업무보고서')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="approvalformcreatemodal-input-3" className="font-bold text-gray-700 dark:text-gray-300 block mb-1">
                {t('양식 설명')}
              </label>
              <input
                id="approvalformcreatemodal-input-3"
                type="text"
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder={t('양식 사용 용도 설명')}
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-bold"
              />
            </div>
            <div>
              <label htmlFor="approvalformcreatemodal-input-4" className="font-bold text-gray-700 dark:text-gray-300 block mb-1">
                {t('기본 결재선 지정 (구분자: ->)')}
              </label>
              <input
                id="approvalformcreatemodal-input-4"
                type="text"
                value={defaultLineText}
                onChange={(e) => setDefaultLineText(e.target.value)}
                placeholder="예: 대리 -> 과장 -> 부장 -> 대표"
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 font-mono font-bold"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t dark:border-neutral-800">
            <button onClick={onClose} className="px-4 py-2 bg-gray-100 text-gray-600 rounded-xl text-xs font-bold">
              {t('취소')}
            </button>
            <button
              onClick={handleCreateForm}
              disabled={isSubmitting}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold disabled:opacity-50"
            >
              {isSubmitting ? t('저장 중...') : t('양식 저장')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
