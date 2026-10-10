"use client";

import { useState } from 'react';
import { validateDisableReason } from './portalModal.logic';

interface PortalDisableDialogProps {
  user: {
    uid: string;
    name: string;
    email: string;
  };
  busy: boolean;
  t: (key: string) => string;
  onConfirm: (reason: string) => Promise<boolean>;
  onCancel: () => void;
}

export function PortalDisableDialog({
  user,
  busy,
  t,
  onConfirm,
  onCancel,
}: PortalDisableDialogProps) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isValid = validateDisableReason(reason).ok;
  const isPending = busy || submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateDisableReason(reason);
    if (!v.ok) return;
    setSubmitting(true);
    try {
      await onConfirm(v.reason);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-xl space-y-4">
      <div>
        <h4 className="text-xs font-bold text-red-900 dark:text-red-300">
          {t('사용 중지')} — {user.name} ({user.email})
        </h4>
        <p className="text-xs text-red-700 dark:text-red-400 mt-1">
          {t('사용 중지하면 이 담당자는 바로 접속할 수 없습니다. 다시 쓰려면 다시 초대해야 합니다.')}
        </p>
      </div>

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
          {t('중지 사유를 입력하세요')}
        </label>
        <textarea
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t('사유 입력')}
          disabled={isPending}
          className="w-full px-3 py-2 text-xs bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={isPending}
          className="px-3 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors min-h-[44px]"
        >
          {t('취소')}
        </button>
        <button
          type="submit"
          disabled={!isValid || isPending}
          className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors min-h-[44px]"
        >
          {t('사용 중지')}
        </button>
      </div>
    </form>
  );
}
