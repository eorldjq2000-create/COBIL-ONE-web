'use client';

import React from 'react';
import { XCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { WorkflowDoc } from '@/hooks/useWorkflowEngine';
import ModalPortal from '@/components/common/ModalPortal';

interface EnterpriseRejectModalProps {
  selectedDoc: WorkflowDoc | null;
  rejectReason: string;
  onRejectReasonChange: (val: string) => void;
  onClose: () => void;
  onConfirmReject: (docId: string) => void;
  isSubmitting: boolean;
}

export default function EnterpriseRejectModal({
  selectedDoc,
  rejectReason,
  onRejectReasonChange,
  onClose,
  onConfirmReject,
  isSubmitting
}: EnterpriseRejectModalProps) {
  const { t } = useLanguage();

  if (!selectedDoc) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4">
        <h3 className="font-extrabold text-base text-gray-900 dark:text-white flex items-center gap-2">
          <XCircle className="w-5 h-5 text-rose-600" />
          결재 문서 반려 ({selectedDoc.doc_title})
        </h3>

        <div>
          <label htmlFor="enterpriserejectmodal-textarea-1" className="block text-xs font-bold text-gray-500 mb-1">{t('반려 사유 *')}</label>
          <textarea id="enterpriserejectmodal-textarea-1"
            value={rejectReason}
            onChange={(e) => onRejectReasonChange(e.target.value)}
            rows={3}
            placeholder={t('반려 사유를 기재해 주세요.')}
            className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-bold text-gray-600 border border-gray-200 dark:border-neutral-800 rounded-xl hover:bg-gray-100 transition disabled:opacity-50"
          >
            {t('취소')}
          </button>
          <button
            type="button"
            onClick={() => selectedDoc.id && onConfirmReject(selectedDoc.id)}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-sm transition disabled:opacity-50"
          >
            {isSubmitting ? "처리 중..." : t('반려 확정')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
