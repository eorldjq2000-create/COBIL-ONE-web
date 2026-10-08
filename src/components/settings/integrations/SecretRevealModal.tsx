import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';

export interface SecretRevealModalProps {
  isOpen: boolean;
  onClose: () => void;
  secret: string | null;
  title?: string;
  onCopyTrigger?: (copyFn: () => Promise<void>) => void;
}

export function SecretRevealModal({
  isOpen,
  onClose,
  secret,
  title,
  onCopyTrigger,
}: SecretRevealModalProps) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  if (!isOpen || !secret) {
    return null;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard fallback
    }
  };

  if (onCopyTrigger) {
    onCopyTrigger(handleCopy);
  }

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {title || t('API 키 발급 완료')}
            </h3>
          </div>

          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
            {t('이 비밀 키는 지금만 확인할 수 있습니다. 창을 닫으면 다시 확인할 수 없으니 안전한 곳에 보관하세요.')}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={secret}
                data-testid="secret-value-input"
                className="w-full font-mono text-xs px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 select-all"
              />
              <button
                type="button"
                onClick={handleCopy}
                data-testid="copy-secret-button"
                className="px-4 py-2.5 min-h-[40px] text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition shrink-0"
              >
                {copied ? t('복사됨') : t('복사')}
              </button>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              data-testid="close-reveal-modal-button"
              className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export default SecretRevealModal;
