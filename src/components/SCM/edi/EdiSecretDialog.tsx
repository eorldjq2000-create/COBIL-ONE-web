'use client';

import React, { useState } from 'react';
import { X, Lock, Key, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { ediMessageFor } from './ediPartner.logic';

interface EdiSecretDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (kind: 'password' | 'private_key', value: string) => Promise<{ ok: boolean; error?: string }>;
}

export default function EdiSecretDialog({ isOpen, onClose, onSave }: EdiSecretDialogProps) {
  const { t } = useLanguage();
  const [kind, setKind] = useState<'password' | 'private_key'>('password');
  const [value, setValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleClose = () => {
    setValue('');
    setError(null);
    onClose();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await onSave(kind, value.trim());
      if (res.ok) {
        setValue('');
        onClose();
      } else {
        setError(res.error || 'INVALID_SECRET');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
        <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              {t('접속 비밀값')}
            </h3>
            <button
              type="button"
              onClick={handleClose}
              className="p-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSave} className="p-5 space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                {t('종류')}
              </label>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm cursor-pointer min-h-[44px]">
                  <input
                    type="radio"
                    name="secretKind"
                    value="password"
                    checked={kind === 'password'}
                    onChange={() => setKind('password')}
                    className="w-4 h-4 text-indigo-600"
                  />
                  <span>{t('비밀번호')}</span>
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer min-h-[44px]">
                  <input
                    type="radio"
                    name="secretKind"
                    value="private_key"
                    checked={kind === 'private_key'}
                    onChange={() => setKind('private_key')}
                    className="w-4 h-4 text-indigo-600"
                  />
                  <span>{t('개인키(OpenSSH/PEM)')}</span>
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
                <Key className="w-3.5 h-3.5" />
                {kind === 'password' ? t('비밀번호') : t('개인키(OpenSSH/PEM)')}
              </label>
              {kind === 'password' ? (
                <input
                  type="password"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  className="w-full px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              ) : (
                <textarea
                  rows={4}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----&#10;..."
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              )}
            </div>

            <p className="text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700">
              {t('저장 후에는 다시 볼 수 없습니다. 바꿀 때만 새로 입력하세요.')}
            </p>

            {error && (
              <div className="p-3 text-xs rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{ediMessageFor(error)}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !value.trim()}
                className="px-4 py-2 min-h-[44px] text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
              >
                {isSubmitting ? '...' : t('저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
