"use client";

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import type { JournalEntry } from './types';

interface JournalConfirmButtonsProps {
  entry: JournalEntry;
  onConfirm: (id: string) => Promise<void> | void;
  onReject: (id: string, reason: string) => Promise<void> | void;
}

export function JournalConfirmButtons({ entry, onConfirm, onReject }: JournalConfirmButtonsProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [isProcessing, setIsProcessing] = useState(false);

  // DRAFT/PENDING 행에만 노출
  if (entry.status !== 'DRAFT' && entry.status !== 'PENDING') {
    return null;
  }

  // 권한 없는 사용자는 버튼 숨김 (appUser role master·admin 또는 permissions.canWriteFinance)
  const canWriteFinance = Boolean(
    appUser &&
      (appUser.role === 'master' ||
        appUser.role === 'admin' ||
        Boolean((appUser as any).is_master) ||
        Boolean((appUser as any).permissions?.canWriteFinance) ||
        Boolean((appUser as any).custom_permissions?.canWriteFinance))
  );

  if (!canWriteFinance) {
    return null;
  }

  const handleConfirm = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      await onConfirm(entry.id);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isProcessing) return;
    const reasonPrompt = window.prompt(t('반려 사유를 입력하세요.'));
    if (!reasonPrompt) return;
    const trimmed = reasonPrompt.trim();
    if (trimmed.length === 0) return;

    setIsProcessing(true);
    try {
      await onReject(entry.id, trimmed);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5 ml-2">
      <button
        type="button"
        disabled={isProcessing}
        onClick={handleConfirm}
        className="px-2 py-0.5 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors shadow-xs"
      >
        {t('확정')}
      </button>
      <button
        type="button"
        disabled={isProcessing}
        onClick={handleReject}
        className="px-2 py-0.5 text-xs font-medium rounded bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition-colors shadow-xs"
      >
        {t('반려')}
      </button>
    </div>
  );
}
