'use client';

import React, { useState } from 'react';
import { X, Upload, AlertTriangle, AlertCircle, CheckCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { inboxMessageFor, uploadSummary } from './ediInbox.logic';
import type { EdiPartner } from './ediPartner.logic';

interface EdiUploadDialogProps {
  isOpen: boolean;
  onClose: () => void;
  partners: EdiPartner[];
  onUpload: (partnerId: string, file: File) => Promise<any>;
  onSuccess?: () => void;
}

export default function EdiUploadDialog({
  isOpen,
  onClose,
  partners,
  onUpload,
  onSuccess,
}: EdiUploadDialogProps) {
  const { t } = useLanguage();
  const [partnerId, setPartnerId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [summaryMsg, setSummaryMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleClose = () => {
    setPartnerId('');
    setFile(null);
    setErrorMsg(null);
    setWarningMsg(null);
    setSummaryMsg(null);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      setErrorMsg(null);
      setWarningMsg(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerId) {
      setErrorMsg(t('거래처를 선택하세요'));
      return;
    }
    if (!file) {
      setErrorMsg(t('파일을 선택해주세요'));
      return;
    }

    setIsUploading(true);
    setErrorMsg(null);
    setWarningMsg(null);
    setSummaryMsg(null);

    try {
      const res = await onUpload(partnerId, file);
      if (!res.ok) {
        if (res.error === 'PO_RESENT_DIFFERENT') {
          setWarningMsg(inboxMessageFor('PO_RESENT_DIFFERENT', res));
        } else {
          setErrorMsg(inboxMessageFor(res.error, res));
        }
        return;
      }

      const docs = res.documents || [];
      const summary = uploadSummary(docs);
      setSummaryMsg(summary);
      if (onSuccess) onSuccess();
    } catch {
      setErrorMsg(inboxMessageFor('INTERNAL_ERROR'));
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center md:p-4 bg-black/60 backdrop-blur-sm">
        <div className="relative w-full md:max-w-md h-full md:h-auto rounded-none md:rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-2xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800 mb-5">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Upload className="w-5 h-5 text-blue-600" />
                {t('EDI 발주 파일 업로드')}
              </h2>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {warningMsg && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-sm flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <span>{warningMsg}</span>
              </div>
            )}

            {summaryMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm flex items-center gap-2">
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{summaryMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {t('거래처 선택')}
                </label>
                <select
                  value={partnerId}
                  onChange={(e) => setPartnerId(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
                >
                  <option value="">{t('거래처 선택')}</option>
                  {partners.map((p) => (
                    <option key={p.partner_id} value={p.partner_id}>
                      {p.client_name || p.sender_id} ({p.partner_id})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {t('EDI 파일 (.edi, .txt, .x12)')}
                </label>
                <input
                  type="file"
                  accept=".edi,.txt,.x12"
                  onChange={handleFileChange}
                  className="w-full text-sm text-zinc-600 dark:text-zinc-400 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-zinc-100 dark:file:bg-zinc-800 file:text-zinc-800 dark:file:text-zinc-200 hover:file:bg-zinc-200 cursor-pointer min-h-[44px]"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 min-h-[44px] rounded-lg border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
                >
                  {summaryMsg ? t('닫기') : t('취소')}
                </button>
                <button
                  type="submit"
                  disabled={isUploading || !partnerId || !file}
                  className="px-5 py-2 min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4" />
                  {isUploading ? t('올리는 중…') : t('올리기')}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
