"use client";

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { hasPermission } from '@/utils/permissions';
import type { JournalEntry } from './types';

interface JournalReverseButtonProps {
  entry: JournalEntry;
  onReverse: (id: string, reason: string) => Promise<void> | void;
}

export function JournalReverseButton({ entry, onReverse }: JournalReverseButtonProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [isProcessing, setIsProcessing] = useState(false);

  // POSTED 또는 APPROVED 이고, 이미 역분개되지 않았으며, 역분개 전표가 아닌 경우에만 노출
  const isPostOrApproved = entry.status === 'POSTED' || entry.status === 'APPROVED';
  const isEligible = isPostOrApproved && !entry.reversed_by && entry.source !== 'REVERSAL' && !entry.reverse_of;

  if (!isEligible) {
    return null;
  }

  // 권한 없는 사용자는 버튼 숨김
  const canWriteFinance = hasPermission(appUser, 'canWriteFinance');
  if (!canWriteFinance) {
    return null;
  }

  const handleReverseClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isProcessing) return;

    const reasonPrompt = window.prompt(t('역분개 사유를 입력하세요.'));
    if (!reasonPrompt) return;
    const trimmed = reasonPrompt.trim();
    if (trimmed.length === 0) return;

    setIsProcessing(true);
    try {
      await onReverse(entry.id, trimmed);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <button
      type="button"
      disabled={isProcessing}
      onClick={handleReverseClick}
      className="px-2 py-0.5 text-xs font-medium rounded bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 transition-colors shadow-xs ml-1.5"
    >
      {t('역분개')}
    </button>
  );
}
