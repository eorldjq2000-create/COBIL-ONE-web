"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { APPROVAL_POLICY } from '@/lib/approval/approvalPolicy';
import { stampUrlToDataUrl } from '@/lib/approval/uploadSignature';
import { Check } from 'lucide-react';

interface MobileApprovalSheetActionsProps {
  isMyTurn: boolean;
  iAlreadyApproved: boolean;
  prog: { approved: number; total: number } | null;
  userStampUrl?: string;
  canWithdraw: boolean;
  processing: boolean;
  onAction: (action: 'APPROVED' | 'REJECTED', comment?: string, signature?: string) => Promise<unknown>;
  onWithdraw?: (comment?: string) => Promise<unknown>;
  onOpenSignModal: () => void;
}

export default function MobileApprovalSheetActions({
  isMyTurn,
  iAlreadyApproved,
  prog,
  userStampUrl,
  canWithdraw,
  processing,
  onAction,
  onWithdraw,
  onOpenSignModal,
}: MobileApprovalSheetActionsProps) {
  const { t } = useLanguage();
  const [comment, setComment] = useState('');
  const [isRejectMode, setIsRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const handleConfirmReject = async () => {
    if (APPROVAL_POLICY.REQUIRE_COMMENT_ON_REJECT && !rejectReason.trim()) return;
    await onAction('REJECTED', rejectReason.trim());
    setIsRejectMode(false);
  };

  const handleApproveWithStamp = async () => {
    if (!userStampUrl) return;
    try {
      const dataUrl = await stampUrlToDataUrl(userStampUrl);
      await onAction('APPROVED', comment, dataUrl);
    } catch {
      await onAction('APPROVED', comment, userStampUrl);
    }
  };

  return (
    <div className="p-4 bg-neutral-950/95 border-t border-neutral-800 shrink-0 space-y-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {isMyTurn ? (
        isRejectMode ? (
          <div className="space-y-2.5">
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t('반려 사유를 입력하세요 (필수)...')}
              rows={2}
              className={`w-full p-3 rounded-xl bg-neutral-900 border border-neutral-700
                text-xs text-neutral-100 placeholder:text-neutral-500
                focus:outline-none focus:border-rose-500`}
            />
            <p className="text-[11px] text-neutral-400">
              ⓘ {t('합의 단계에서는 한 명이 반려해도 문서 전체가 반려됩니다.')}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setIsRejectMode(false)}
                disabled={processing}
                className="flex-1 min-h-11 py-2.5 rounded-xl bg-neutral-800 text-neutral-300 font-bold text-xs active:scale-95"
              >
                {t('취소')}
              </button>
              <button
                onClick={handleConfirmReject}
                disabled={processing || (APPROVAL_POLICY.REQUIRE_COMMENT_ON_REJECT && !rejectReason.trim())}
                className="flex-1 min-h-11 py-2.5 rounded-xl bg-rose-600 disabled:opacity-50 text-white font-bold text-xs active:scale-95"
              >
                {t('반려 확정')}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('승인 의견 (선택 입력)...')}
              className={`w-full px-3 py-2.5 rounded-xl bg-neutral-900 border
                border-neutral-700 text-xs text-neutral-100 placeholder:text-neutral-500
                focus:outline-none focus:border-amber-500`}
            />
            <div className="flex gap-2">
              <button
                onClick={() => setIsRejectMode(true)}
                disabled={processing}
                className="flex-1 min-h-11 py-2.5 rounded-xl bg-neutral-800 text-rose-400 border border-rose-900/40 font-bold text-xs active:scale-95"
              >
                {t('반려')}
              </button>
              <button
                onClick={() => (userStampUrl ? handleApproveWithStamp() : onOpenSignModal())}
                disabled={processing}
                className={`flex-[2] min-h-11 py-2.5 rounded-xl bg-emerald-600 text-white
                  font-bold text-xs flex items-center justify-center gap-1.5
                  active:scale-95 shadow-lg shadow-emerald-950/40`}
              >
                <Check className="w-4 h-4" />
                {userStampUrl ? t('도장으로 승인') : t('서명하고 승인')}
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="text-center py-2 text-xs text-neutral-400">
          {iAlreadyApproved
            ? t(`내가 승인했습니다. 나머지 합의 대기 중 (${prog?.approved}/${prog?.total})`)
            : t('현재 내 차례가 아닙니다.')}
        </div>
      )}

      {canWithdraw && onWithdraw && !isRejectMode && (
        <button
          onClick={() => onWithdraw(comment)}
          disabled={processing}
          className="w-full min-h-11 py-2 rounded-xl text-neutral-400 border border-neutral-800 font-bold text-xs hover:text-neutral-200 active:scale-95"
        >
          {t('기안 회수')}
        </button>
      )}
    </div>
  );
}
