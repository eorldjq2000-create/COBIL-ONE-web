'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { apiFetch } from '@/lib/apiClient';
import { idemKeyFor } from './filingEditor.logic';
import { buildFiledBody } from './filingFinish.logic';
import { messageFor } from './filingErrors.logic';

interface FiledDialogProps {
  isOpen: boolean;
  onClose: () => void;
  batchId: string;
  onSuccess: () => Promise<void> | void;
}

export default function FiledDialog({ isOpen, onClose, batchId, onSuccess }: FiledDialogProps) {
  const { t } = useLanguage();
  const [agencyResult, setAgencyResult] = useState<'NO_ERROR' | 'HAD_ERRORS' | 'UNKNOWN' | null>(null);
  const [receiptNo, setReceiptNo] = useState('');
  const [submissionNote, setSubmissionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const idemRef = useRef<{ hash: string; key: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setAgencyResult(null);
      setReceiptNo('');
      setSubmissionNote('');
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const resultOptions: Array<{ value: 'NO_ERROR' | 'HAD_ERRORS' | 'UNKNOWN'; label: string }> = [
    { value: 'NO_ERROR', label: t('오류 없이 접수됨') },
    { value: 'HAD_ERRORS', label: t('오류·반송 있음') },
    { value: 'UNKNOWN', label: t('모름') },
  ];

  const handleSubmit = async () => {
    if (!agencyResult || submitting) return;
    const filedRes = buildFiledBody({
      agency_result: agencyResult,
      receipt_no: receiptNo,
      submission_note: submissionNote,
    });
    if (!filedRes.ok) {
      setErrorMsg(messageFor(filedRes.code));
      return;
    }

    const bodyJson = JSON.stringify(filedRes.body);
    const idemKey = idemKeyFor(bodyJson, idemRef.current);
    idemRef.current = { hash: bodyJson, key: idemKey };

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/hr/filing/batches/${batchId}/filed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: bodyJson,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setErrorMsg(messageFor(errJson.code || 'INVALID_INPUT'));
        setSubmitting(false);
        return;
      }

      await onSuccess();
      onClose();
    } catch {
      setErrorMsg(t('제출 완료 처리에 실패했습니다'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4">
        <div className={`w-full h-full sm:h-auto sm:max-h-[85vh] sm:max-w-md sm:rounded-2xl flex flex-col overflow-hidden text-xs
          bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800`}>
          <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800">
            <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{t('제출 완료로 표시')}</h3>
            <button
              type="button" onClick={onClose} disabled={submitting}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-neutral-600 disabled:opacity-40"
            >
              ✕
            </button>
          </div>

          <div className="p-4 overflow-y-auto flex-1 space-y-4">
            <div>
              <div className="font-bold text-neutral-700 dark:text-neutral-300 mb-2">{t('기관 처리 결과')}</div>
              <div className="space-y-2">
                {resultOptions.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer min-h-[44px] transition-colors ${
                      agencyResult === opt.value
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    <input
                      type="radio" name="agency_result" value={opt.value}
                      checked={agencyResult === opt.value}
                      onChange={() => { setAgencyResult(opt.value); setErrorMsg(null); }}
                      disabled={submitting} className="accent-blue-600 w-4 h-4"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-neutral-600 dark:text-neutral-300">{t('접수번호(선택)')}</label>
              <input
                type="text" value={receiptNo} onChange={(e) => { setReceiptNo(e.target.value); setErrorMsg(null); }}
                maxLength={40} disabled={submitting} placeholder={t('접수번호')}
                className="w-full min-h-[44px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-neutral-600 dark:text-neutral-300">{t('메모(선택)')}</label>
              <textarea
                value={submissionNote} onChange={(e) => { setSubmissionNote(e.target.value); setErrorMsg(null); }}
                maxLength={200} rows={3} disabled={submitting} placeholder={t('메모')}
                className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white resize-none"
              />
            </div>

            {errorMsg && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 rounded-xl">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-end gap-2 bg-neutral-50/50 dark:bg-neutral-900/50">
            <button
              type="button" onClick={onClose} disabled={submitting}
              className="min-h-[44px] px-4 font-semibold text-neutral-600 dark:text-neutral-300 hover:text-neutral-800 disabled:opacity-40"
            >
              {t('취소')}
            </button>
            <button
              type="button" onClick={handleSubmit} disabled={!agencyResult || submitting}
              className="min-h-[44px] px-5 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting ? t('처리 중...') : t('저장')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
