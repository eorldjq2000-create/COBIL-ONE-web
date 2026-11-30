'use client';

import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { toast } from 'sonner';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import { requestLocalLicenseLogin } from '@/lib/v2/localAuthClient';
import LicenseCodeInput from './LicenseCodeInput';

export interface LicenseActivationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

export default function LicenseActivationModal({
  isOpen,
  onClose,
  onSuccess,
}: LicenseActivationModalProps) {
  const { t } = useLanguage();
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  if (!isOpen) return null;

  const submitLicenseCode = async (licenseCode: string) => {
    setSubmitting(true);
    setErrorText(null);
    try {
      const res = await apiFetch('/api/v2/me/license', {
        method: 'POST',
        body: JSON.stringify({ action: 'ACTIVATE', code: licenseCode }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        const serverMsg = typeof errBody?.error?.message === 'string' ? errBody.error.message.trim() : '';
        setErrorText(serverMsg || t('local.modal.activationFailed'));
        return;
      }
      toast.success(t('local.modal.codeSuccess'));
      await requestLocalLicenseLogin([]);
      setCode('');
      await onSuccess();
      onClose();
    } catch {
      setErrorText(t('local.modal.activationFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setErrorText(t('local.modal.codeRequired'));
      return;
    }
    await submitLicenseCode(trimmed);
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="local-license-modal-title"
      >
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id="local-license-modal-title"
                className="text-lg font-semibold text-neutral-900 dark:text-neutral-100"
              >
                {t('local.modal.title')}
              </h2>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                {t('local.modal.subtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('local.modal.close')}
              className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-neutral-400 dark:hover:bg-neutral-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={(e) => void handleCodeSubmit(e)} className="mt-5 space-y-3">
            <div>
              <label
                htmlFor="local-license-code-input"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300"
              >
                {t('local.modal.codeLabel')}
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <KeyRound className="h-4 w-4 shrink-0 text-neutral-400" />
                <LicenseCodeInput id="local-license-code-input" value={code} onChange={setCode} disabled={submitting} className="flex-1" />
              </div>
              <p className="mt-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                {t('local.modal.accumulateNotice')}
              </p>
            </div>

            {errorText && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                {errorText}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60"
            >
              {submitting ? t('local.modal.submitting') : t('local.modal.submitCodeBtn')}
            </button>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
