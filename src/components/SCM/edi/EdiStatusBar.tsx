'use client';

import React, { useState } from 'react';
import { Lock, AlertCircle, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import {
  EdiPartner,
  statusActions,
  ediMessageFor,
  StatusActionItem,
} from './ediPartner.logic';

interface EdiStatusBarProps {
  partner: EdiPartner;
  isActionLoading: boolean;
  onAction: (action: 'TO_TEST' | 'GO_LIVE' | 'PAUSE' | 'RESUME') => Promise<void>;
  onArchive: (rev: number) => Promise<void>;
  onRefresh: () => void;
  error?: string | null;
}

export default function EdiStatusBar({
  partner,
  isActionLoading,
  onAction,
  onArchive,
  onRefresh,
  error,
}: EdiStatusBarProps) {
  const { t } = useLanguage();
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const actions = statusActions(partner);

  const renderActionButton = (
    label: string,
    item: StatusActionItem,
    onClick: () => void,
    variant: 'default' | 'danger' = 'default'
  ) => {
    const isDanger = variant === 'danger';
    return (
      <button
        type="button"
        disabled={!item.enabled || isActionLoading}
        onClick={onClick}
        title={item.reason}
        className={[
          'px-4 py-2 min-h-[44px] text-sm font-medium rounded-lg border transition flex items-center justify-center gap-1.5',
          !item.enabled
            ? 'opacity-50 cursor-not-allowed bg-zinc-100 dark:bg-zinc-800 text-zinc-400 border-zinc-200 dark:border-zinc-700'
            : isDanger
            ? 'border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
            : 'border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800',
        ].join(' ')}
      >
        {!item.enabled && item.reason && <Lock className="w-3.5 h-3.5 shrink-0" />}
        {label}
      </button>
    );
  };

  const activeReason =
    actions.goLive.reason || actions.toTest.reason || actions.archive.reason;

  return (
    <div className="space-y-2">
      {error && (
        <div className="p-3 text-sm rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error === 'REV_CONFLICT' ? t('다른 사람이 먼저 고쳤습니다') : ediMessageFor(error)}</span>
          </div>
          {error === 'REV_CONFLICT' && (
            <button
              type="button"
              onClick={onRefresh}
              className="text-xs font-semibold underline ml-2 flex items-center gap-1 min-h-[44px] px-2"
            >
              <RefreshCw className="w-3 h-3" />
              {t('새로고침')}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200 dark:border-zinc-700">
        <div className="flex flex-wrap items-center gap-2">
          {renderActionButton(t('시험으로'), actions.toTest, () => onAction('TO_TEST'))}
          {renderActionButton(
            actions.goLive.action === 'RESUME' ? t('다시 운영') : t('운영 시작'),
            actions.goLive,
            () => onAction(actions.goLive.action as any)
          )}
          {renderActionButton(t('일시 중지'), actions.pause, () => onAction('PAUSE'))}
          {renderActionButton(t('보관'), actions.archive, () => setShowArchiveConfirm(true), 'danger')}
        </div>

        {activeReason && (
          <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5 py-1">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{activeReason}</span>
          </div>
        )}
      </div>

      {showArchiveConfirm && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <div className="w-full max-w-sm p-6 bg-white dark:bg-zinc-900 rounded-2xl shadow-xl border border-zinc-200 dark:border-zinc-800 space-y-4">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                {t('정말 보관하시겠습니까?')}
              </h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {t('보관된 거래처는 목록에서 숨겨집니다.')}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowArchiveConfirm(false)}
                  className="px-4 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                >
                  {t('취소')}
                </button>
                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={async () => {
                    await onArchive(partner.rev);
                    setShowArchiveConfirm(false);
                  }}
                  className="px-4 py-2 min-h-[44px] text-sm rounded-lg bg-red-600 text-white font-medium hover:bg-red-700"
                >
                  {t('보관')}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
