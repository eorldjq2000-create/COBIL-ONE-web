"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDateTime } from '@/lib/kst';
import { canActOnCurrentStep, isParallelStep, stepProgress } from '@/lib/approval/lineHelpers';
import { X, Paperclip, ChevronDown, ChevronUp } from 'lucide-react';
import ApprovalIntegrityBadge from '@/components/approval/components/ApprovalIntegrityBadge';
import ApprovalCommentHistory from '@/components/approval/components/ApprovalCommentHistory';
import FullScreenSignatureModal from '@/components/approval/components/FullScreenSignatureModal';
import ModalPortal from '@/components/common/ModalPortal';
import MobileApprovalLine from './MobileApprovalLine';
import MobileApprovalSheetActions from './MobileApprovalSheetActions';
import type { MobileApprovalDoc } from '../types';

interface MobileApprovalSheetProps {
  doc: MobileApprovalDoc | null;
  loading: boolean;
  currentUserUid?: string;
  currentUserRank?: string;
  currentUserRole?: string;
  userStampUrl?: string;
  onClose: () => void;
  onAction: (action: 'APPROVED' | 'REJECTED', comment?: string, signature?: string) => Promise<unknown>;
  onWithdraw?: (comment?: string) => Promise<unknown>;
  processing: boolean;
}

export default function MobileApprovalSheet({
  doc,
  loading,
  currentUserUid,
  currentUserRank,
  currentUserRole,
  userStampUrl,
  onClose,
  onAction,
  onWithdraw,
  processing,
}: MobileApprovalSheetProps) {
  const { t, formatCurrency } = useLanguage();
  const [isSignModalOpen, setIsSignModalOpen] = useState(false);
  const [isLineOpen, setIsLineOpen] = useState(true);

  if (!doc && !loading) return null;

  const isMyTurn = doc && currentUserUid
    ? canActOnCurrentStep(doc, currentUserUid, currentUserRank, currentUserRole)
    : false;

  const line = Array.isArray(doc?.approval_line) ? doc.approval_line : [];
  const curIdx = doc?.current_step_index ?? 0;
  const currentStep = line[curIdx];
  const isParallel = currentStep && isParallelStep(currentStep);
  const prog = isParallel ? stepProgress(currentStep) : null;
  const myItem = isParallel && currentUserUid
    ? currentStep.approvers.find((a) => a.uid === currentUserUid)
    : null;
  const iAlreadyApproved = myItem?.status === 'APPROVED';

  const canWithdraw = doc?.status === 'PENDING' &&
    (doc.requester_uid === currentUserUid || doc.uid === currentUserUid) &&
    curIdx === 0 &&
    (!isParallel || (prog && prog.approved === 0));

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/70 backdrop-blur-sm">
      <div className="bg-[#0f1015] border-t border-neutral-800 rounded-t-3xl max-h-[85dvh] flex flex-col shadow-2xl overflow-x-hidden">
        {/* Handle bar */}
        <div className="pt-2 pb-1 flex justify-center shrink-0 cursor-pointer" onClick={onClose}>
          <div className="w-12 h-1 bg-neutral-600 rounded-full" />
        </div>

        {/* Header */}
        <div className="px-5 py-3 border-b border-neutral-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 truncate pr-2">
            <h2 className="font-bold text-base text-neutral-100 truncate">
              {doc?.title || t('결재 상세')}
            </h2>
            {doc && (doc.status === 'APPROVED' || doc.status === 'REJECTED') && (
              <ApprovalIntegrityBadge approvalId={doc.id} />
            )}
          </div>
          <button
            onClick={onClose}
            className="w-11 h-11 flex items-center justify-center rounded-full text-neutral-400 hover:text-white shrink-0 active:scale-95"
            aria-label={t('닫기')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body (scrollable) */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs text-neutral-300">
          {/* Meta Info */}
          <div className="p-3 rounded-2xl bg-neutral-900/80 border border-neutral-800/80 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-neutral-200">
                {doc?.requester_name || t('기안자')} · {doc?.requester_dept || ''}
              </span>
              {doc?.amount !== undefined && doc?.amount !== null && (
                <span className="font-bold text-amber-400 font-mono text-sm">
                  {formatCurrency(doc.amount)}
                </span>
              )}
            </div>
            <div className="text-[11px] text-neutral-500 font-mono">
              {t('기안')}: {formatKstDateTime(doc?.created_at)}
            </div>
          </div>

          {/* Toggleable Approval Line */}
          <div className="rounded-2xl bg-neutral-900/50 border border-neutral-800/80 p-3">
            <button
              onClick={() => setIsLineOpen(!isLineOpen)}
              className="w-full flex items-center justify-between text-xs font-bold text-neutral-300 min-h-6"
            >
              <span>{t('결재 진행선')}</span>
              {isLineOpen ? (
                <ChevronUp className="w-4 h-4 text-neutral-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-neutral-500" />
              )}
            </button>
            {isLineOpen && doc && <MobileApprovalLine doc={doc} currentUserUid={currentUserUid} />}
          </div>

          {/* Doc Content */}
          <div className="space-y-1.5">
            <span className="font-bold text-neutral-400 block">{t('기안 내용')}</span>
            <div className="p-3.5 rounded-2xl bg-neutral-900 border border-neutral-800 whitespace-pre-wrap leading-relaxed text-neutral-200 min-h-[90px]">
              {doc?.content ? String(doc.content) : t('내용이 없습니다.')}
            </div>
          </div>

          {/* Attachments */}
          {doc?.attached_file_url && (
            <a
              href={doc.attached_file_url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 p-3 rounded-xl bg-neutral-900 border border-neutral-800 text-blue-400 font-medium hover:underline min-h-11"
            >
              <Paperclip className="w-4 h-4 shrink-0" />
              <span className="truncate">{t('첨부 파일 열기')}</span>
            </a>
          )}

          {/* Comments History */}
          {Array.isArray(doc?.comments) && doc.comments.length > 0 && (
            <ApprovalCommentHistory comments={doc.comments} />
          )}
        </div>

        {/* Footer Actions */}
        <MobileApprovalSheetActions
          isMyTurn={Boolean(isMyTurn)}
          iAlreadyApproved={Boolean(iAlreadyApproved)}
          prog={prog}
          userStampUrl={userStampUrl}
          canWithdraw={Boolean(canWithdraw)}
          processing={processing}
          onAction={onAction}
          onWithdraw={onWithdraw}
          onOpenSignModal={() => setIsSignModalOpen(true)}
        />
      </div>

      <FullScreenSignatureModal
        isOpen={isSignModalOpen}
        onClose={() => setIsSignModalOpen(false)}
        onApply={async (sig) => {
          setIsSignModalOpen(false);
          await onAction('APPROVED', '', sig);
        }}
        getOptimizedDataUrl={(canvas) => canvas?.toDataURL('image/png') || ''}
      />
      </div>
    </ModalPortal>
  );
}
