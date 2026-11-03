import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';
import { useApiClient } from '@/lib/apiClient';

/** 보관기간 경과 전표의 감사대응 예외열람 — 사유를 받아 서버에 WORM 기록 후 열람을 연다 */
interface Props {
  auditModalEntryId: string;
  onClose: () => void;
  onUnlocked: (entryId: string) => void;
}

export default function JournalAuditOverrideModal({ auditModalEntryId, onClose, onUnlocked }: Props) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [auditReason, setAuditReason] = useState('');
  const [isSubmittingAudit, setIsSubmittingAudit] = useState(false);

  const handleAuditOverrideSubmit = async () => {
    if (!auditModalEntryId || !auditReason.trim()) {
      toast.error(t('열람 사유를 입력해주세요.'));
      return;
    }
    setIsSubmittingAudit(true);
    try {
      const res = await apiFetch('/api/audit/retention-override', {
        method: 'POST',
        body: JSON.stringify({
          targetModule: 'JOURNAL_ENTRY',
          targetId: auditModalEntryId,
          audit_access_reason: auditReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '열람 예외 승인 실패');

      toast.success(t('감사대응 예외열람 승인 및 WORM 기록 완료'));
      onUnlocked(auditModalEntryId);
      setAuditReason('');
    } catch (err: any) {
      toast.error(err.message || t('예외열람 처리 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmittingAudit(false);
    }
  };

  return (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-lg">
              <ShieldAlert className="w-6 h-6" />
              {t('감사/세무조사 예외열람 승인')}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t('보관기간(5년)이 경과하여 잠긴 문서입니다. 관리자 권한으로 예외열람 시 사유를 입력해야 하며, 이 작업은 법적 증명용 WORM 감사로그에 영구 기록됩니다.')}
            </p>
            <div>
              <label htmlFor="journalentriestable-input-101" className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">{t('열람 사유 (필수)')}</label>
              <textarea id="journalentriestable-input-101" 
                rows={3}
                value={auditReason}
                onChange={e => setAuditReason(e.target.value)}
                placeholder={t('예: 2026년 국세청 세무조사 증빙 제출 요청건')}
                className="w-full p-3 text-sm border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => { onClose(); setAuditReason(''); }}
                className="px-4 py-2 text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg"
              >
                {t('취소')}
              </button>
              <button
                disabled={isSubmittingAudit}
                onClick={handleAuditOverrideSubmit}
                className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition disabled:opacity-50"
              >
                {isSubmittingAudit ? t('기록 중...') : t('예외열람 및 WORM 기록')}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
  );
}
