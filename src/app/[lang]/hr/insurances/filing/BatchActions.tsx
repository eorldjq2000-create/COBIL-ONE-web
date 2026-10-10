'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import { apiFetch } from '@/lib/apiClient';
import { actionsFor, showReturnedBanner, buildCorrectionBody } from './filingFinish.logic';
import { newIdemKey } from './filingEditor.logic';
import { messageFor } from './filingErrors.logic';
import FiledDialog from './FiledDialog';
import RrnEntryDialog from './RrnEntryDialog';
import type { FilingBatchDetail } from '@/hooks/hr/useFilingBatchEditor';

interface BatchActionsProps {
  batch: FilingBatchDetail;
  onReload: () => Promise<void> | void;
  onNavigateBatch?: (batchId: string) => void;
  placement?: 'banner' | 'buttons' | 'header';
  errorCount?: number;
  submitGuide?: string[] | string;
}

export default function BatchActions({
  batch, onReload, onNavigateBatch, placement, errorCount, submitGuide,
}: BatchActionsProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [filedDialogOpen, setFiledDialogOpen] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [rrnDialogOpen, setRrnDialogOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [creatingCorrection, setCreatingCorrection] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const actions = actionsFor(batch, { errorCount, user: appUser });
  const isReturned = showReturnedBanner(batch);

  if (placement === 'banner') {
    if (!isReturned) return null;
    return (
      <div className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200">
        <span>⚠️ {t('반송 내용을 메모에 남기고, 고친 뒤 [정정 묶음 만들기]를 누르세요')}</span>
      </div>
    );
  }

  const handleCreateCorrection = async () => {
    setActionError(null);
    const corrRes = buildCorrectionBody(batch);
    if (!corrRes.ok) {
      setActionError(messageFor(corrRes.code));
      return;
    }
    setCreatingCorrection(true);
    try {
      const res = await apiFetch('/api/hr/filing/batches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': newIdemKey() },
        body: JSON.stringify(corrRes.body),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const code = errJson.code || 'INVALID_INPUT';
        setActionError(code === 'NOT_CORRECTABLE' ? t('정정 가능한 묶음이 아닙니다') : messageFor(code));
        return;
      }
      const newBatch = await res.json();
      if (newBatch?.id && onNavigateBatch) onNavigateBatch(newBatch.id);
      else await onReload();
    } catch {
      setActionError(t('정정 묶음을 만들지 못했습니다'));
    } finally {
      setCreatingCorrection(false);
    }
  };

  const handleDiscard = async () => {
    setDiscarding(true);
    setActionError(null);
    try {
      const res = await apiFetch(`/api/hr/filing/batches/${batch.id}/discard`, { method: 'POST' });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setActionError(messageFor(errJson.code || 'INVALID_STATUS'));
        return;
      }
      setDiscardDialogOpen(false);
      await onReload();
    } catch {
      setActionError(t('폐기하지 못했습니다'));
    } finally {
      setDiscarding(false);
    }
  };

  return (
    <>
      {!placement && isReturned && (
        <div className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200">
          <span>⚠️ {t('반송 내용을 메모에 남기고, 고친 뒤 [정정 묶음 만들기]를 누르세요')}</span>
        </div>
      )}
      {actionError && (
        <div className="w-full p-3 bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 rounded-xl text-xs">
          {actionError}
        </div>
      )}
      <div className="inline-flex flex-wrap items-center gap-2">
        {actions.includes('CREATE_FILE') && (
          <button type="button" onClick={() => setRrnDialogOpen(true)} className="min-h-[44px] px-5 font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
            {t('파일 만들기')}
          </button>
        )}
        {actions.includes('RE_DOWNLOAD') && (
          <button type="button" onClick={() => setRrnDialogOpen(true)} className="min-h-[44px] px-4 font-bold rounded-xl bg-neutral-800 hover:bg-neutral-900 text-white dark:bg-neutral-700 dark:hover:bg-neutral-600">
            {t('다시 받기')}
          </button>
        )}
        {actions.includes('MARK_FILED') && (
          <button type="button" onClick={() => setFiledDialogOpen(true)} className="min-h-[44px] px-4 font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white">
            {t('제출 완료로 표시')}
          </button>
        )}
        {actions.includes('CREATE_CORRECTION') && (
          <button type="button" onClick={handleCreateCorrection} disabled={creatingCorrection} className="min-h-[44px] px-4 font-bold rounded-xl bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40">
            {creatingCorrection ? t('정정 묶음 생성 중...') : t('정정 묶음 만들기')}
          </button>
        )}
        {actions.includes('VIEW_CORRECTION') && (
          <button type="button" onClick={() => {
            const targetId = (batch as unknown as { corrected_by_batch_id?: string }).corrected_by_batch_id;
            if (targetId && onNavigateBatch) onNavigateBatch(targetId);
          }} className="min-h-[44px] px-4 font-bold rounded-xl bg-neutral-800 hover:bg-neutral-900 text-white dark:bg-neutral-700 dark:hover:bg-neutral-600">
            {t('정정 묶음 보기')}
          </button>
        )}
        {actions.includes('DISCARD') && (
          <button type="button" onClick={() => { setActionError(null); setDiscardDialogOpen(true); }} className="min-h-[44px] px-4 font-semibold rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200">
            {t('폐기')}
          </button>
        )}
      </div>

      {rrnDialogOpen && (
        <RrnEntryDialog isOpen={rrnDialogOpen} onClose={() => setRrnDialogOpen(false)} batch={batch} onSuccess={onReload} submitGuide={submitGuide} />
      )}

      {filedDialogOpen && (
        <FiledDialog isOpen={filedDialogOpen} onClose={() => setFiledDialogOpen(false)} batchId={batch.id} onSuccess={onReload} />
      )}

      {discardDialogOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl flex flex-col overflow-hidden text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800">
                <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{t('묶음 폐기')}</h3>
                <button type="button" onClick={() => setDiscardDialogOpen(false)} disabled={discarding} className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-neutral-600 disabled:opacity-40">✕</button>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed">{t('이 묶음을 폐기합니다. 묶음에 담긴 사람은 다시 다른 묶음에 넣을 수 있습니다.')}</p>
              </div>
              <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-end gap-2 bg-neutral-50/50 dark:bg-neutral-900/50">
                <button type="button" onClick={() => setDiscardDialogOpen(false)} disabled={discarding} className="min-h-[44px] px-4 font-semibold text-neutral-600 dark:text-neutral-300 hover:text-neutral-800 disabled:opacity-40">{t('취소')}</button>
                <button type="button" onClick={handleDiscard} disabled={discarding} className="min-h-[44px] px-5 bg-rose-600 text-white font-bold rounded-xl disabled:opacity-40">{discarding ? t('폐기 처리 중...') : t('폐기')}</button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
