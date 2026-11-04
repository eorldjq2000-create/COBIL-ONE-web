"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { X } from 'lucide-react';
import { CertificationBasicFields, type CertificationFormData } from './CertificationBasicFields';
import { CertificationSurveillanceEditor } from './CertificationSurveillanceEditor';
import type { CertificationRecord } from './types';

interface CertificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: CertificationRecord | null;
}

export function CertificationModal({
  isOpen,
  onClose,
  onSuccess,
  initialData,
}: CertificationModalProps) {
  const { t } = useLanguage();
  const [formData, setFormData] = useState<CertificationFormData>({
    type: initialData?.type || 'ISO 9001',
    name: initialData?.name || '',
    body: initialData?.body || '',
    certNo: initialData?.cert_no || '',
    issued: initialData?.issued || '',
    expires: initialData?.expires || '',
    costWon: initialData?.cost_won || 0,
    notes: initialData?.notes || '',
  });
  const [survDates, setSurvDates] = useState<string[]>(initialData?.surveillance_dates || []);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handlePatchForm = (patch: Partial<CertificationFormData>) => {
    setFormData((prev) => ({ ...prev, ...patch }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.expires < formData.issued) {
      setErrorMsg(t('만료일자는 발급일자보다 이후여야 합니다.'));
      return;
    }
    setSubmitting(true);
    setErrorMsg('');

    try {
      const payload = {
        type: formData.type,
        name: formData.name,
        body: formData.body,
        cert_no: formData.certNo,
        issued: formData.issued,
        expires: formData.expires,
        surveillance_dates: survDates,
        cost_won: formData.costWon,
        notes: formData.notes,
      };

      const url = initialData
        ? `/api/qms/certifications/${initialData.id}`
        : '/api/qms/certifications';
      const method = initialData ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || t('저장에 실패했습니다.'));
        return;
      }

      onSuccess();
      onClose();
    } catch {
      setErrorMsg(t('저장 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl w-full max-w-lg p-6 shadow-xl max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
              {initialData ? t('인증 정보 수정') : t('신규 인증 등록')}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600">
              <X className="w-5 h-5" />
            </button>
          </div>

          {errorMsg && (
            <div className="mt-3 p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-rose-700 text-xs rounded-lg">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4 overflow-y-auto flex-1 pr-1">
            <CertificationBasicFields data={formData} onChange={handlePatchForm} />
            <CertificationSurveillanceEditor survDates={survDates} onChange={setSurvDates} />

            <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 text-xs rounded bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? t('저장 중...') : t('저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
