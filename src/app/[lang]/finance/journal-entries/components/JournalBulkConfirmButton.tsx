"use client";

import { useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { hasPermission } from '@/utils/permissions';
import { bulkConfirm, describeFailures } from './journalBulk.logic';

interface JournalBulkConfirmButtonProps {
  entries: { id: string; status?: string; row_version?: string }[];
  visible: boolean;
  onDone: () => void | Promise<void>;
}

export function JournalBulkConfirmButton({
  entries,
  visible,
  onDone,
}: JournalBulkConfirmButtonProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [isProcessing, setIsProcessing] = useState(false);

  const canWriteFinance = hasPermission(appUser, 'canWriteFinance');
  if (!canWriteFinance || !visible) {
    return null;
  }

  const pendingEntries = entries.filter(
    (e) => (e.status === 'DRAFT' || e.status === 'PENDING') && typeof e.row_version === 'string'
  );
  const n = pendingEntries.length;
  if (n === 0) {
    return null;
  }

  const handleBulkConfirm = async () => {
    if (isProcessing) return;

    const askMessage =
      t('journal.bulk.confirm_ask') ||
      '표시 중인 승인 대기 전표를 모두 확정합니다. 확정 후에는 역분개로만 되돌릴 수 있습니다. 진행할까요?';
    if (!window.confirm(askMessage)) {
      return;
    }

    setIsProcessing(true);
    try {
      const items = pendingEntries.map((e) => ({ id: e.id, row_version: e.row_version as string }));
      const result = await bulkConfirm(items, async (chunk) => {
        const res = await apiFetch('/api/v2/journal-entries/bulk-confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ items: chunk }),
        });
        let body: any = null;
        try {
          body = await res.json();
        } catch {
          body = {};
        }
        return { status: res.status, body };
      });

      const summaryParts = [
        `확정 ${result.posted}건`,
        `건너뜀 ${result.skipped}건`,
      ];
      if (result.unbalanced.length > 0) {
        summaryParts.push(`차대 불일치로 제외 ${result.unbalanced.length}건`);
      }
      if (result.failed.length > 0) {
        summaryParts.push(`확정 못 함 ${result.failed.length}건(${describeFailures(result.failed)})`);
      }
      toast.success(summaryParts.join(', '));

      if (result.stoppedReason) {
        toast.error(result.stoppedReason);
      }

      await onDone();
    } catch (error: any) {
      toast.error(error?.message || '일괄 확정 중 오류가 발생했습니다.');
    } finally {
      setIsProcessing(false);
    }
  };

  const buttonLabel =
    (t('journal.bulk.confirm') || '표시 중 대기 전표 일괄 확정') + ' (' + n + ')';

  return (
    <button
      type="button"
      disabled={isProcessing}
      onClick={handleBulkConfirm}
      className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-md shadow-sm transition-colors"
    >
      {buttonLabel}
    </button>
  );
}
