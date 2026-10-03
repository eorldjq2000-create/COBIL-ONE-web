"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDateTime } from '@/lib/kst';
import { canActOnCurrentStep, isParallelStep, stepProgress } from '@/lib/approval/lineHelpers';
import type { MobileApprovalDoc } from '../types';

interface MobileApprovalCardProps {
  doc: MobileApprovalDoc;
  currentUserUid?: string;
  currentUserRank?: string;
  currentUserRole?: string;
  onClick: () => void;
}

export default function MobileApprovalCard({
  doc,
  currentUserUid,
  currentUserRank,
  currentUserRole,
  onClick,
}: MobileApprovalCardProps) {
  const { t, formatCurrency } = useLanguage();
  const isMyTurn = currentUserUid
    ? canActOnCurrentStep(doc, currentUserUid, currentUserRank, currentUserRole)
    : false;

  const line = Array.isArray(doc.approval_line) ? doc.approval_line : [];
  const curIdx = doc.current_step_index ?? 0;
  const currentStep = line[curIdx];

  let stepSummary = '';
  if (currentStep && isParallelStep(currentStep)) {
    const prog = stepProgress(currentStep);
    stepSummary = `${t('합의')} ${prog.approved}/${prog.total}`;
  } else if (currentStep) {
    const s = currentStep as { name?: string; user_name?: string; rank?: string };
    stepSummary = s.name || s.user_name || `${curIdx + 1}${t('단계')}`;
  }

  // Check if I already approved this parallel step
  let iAlreadyApproved = false;
  if (currentStep && isParallelStep(currentStep) && currentUserUid) {
    const member = currentStep.approvers.find((a) => a.uid === currentUserUid);
    if (member && member.status === 'APPROVED') {
      iAlreadyApproved = true;
    }
  }

  return (
    <div
      onClick={onClick}
      role="button"
      tabIndex={0}
      className={`p-4 bg-white dark:bg-neutral-900 border border-neutral-200/80
        dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-[0.98]
        transition-all shadow-sm hover:border-amber-400/50 cursor-pointer
        space-y-2 select-none`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold text-sm text-neutral-900 dark:text-neutral-100 line-clamp-2 leading-snug">
          {doc.title || t('제목 없음')}
        </h3>
        {doc.amount !== undefined && doc.amount !== null && (
          <span className="text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0 font-mono">
            {formatCurrency(doc.amount)}
          </span>
        )}
      </div>

      <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5 truncate">
        <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">
          {doc.requester_name || t('기안자')}
        </span>
        <span>·</span>
        <span className="truncate">{doc.requester_dept || doc.doc_type || ''}</span>
        <span>·</span>
        <span className="shrink-0 font-mono text-[11px]">
          {formatKstDateTime(doc.created_at).slice(5, 16)}
        </span>
      </div>

      <div className="flex items-center justify-between text-xs pt-1 border-t border-neutral-100 dark:border-neutral-800/60">
        <div className="flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400 text-[11px] truncate">
          {stepSummary && (
            <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 font-mono font-medium">
              {stepSummary}
            </span>
          )}
          <span className="text-[10px] text-neutral-400">
            {curIdx + 1}/{line.length || 1}
          </span>
        </div>

        <div className="shrink-0">
          {doc.status === 'APPROVED' ? (
            <span className="text-emerald-500 font-bold text-[11px]">
              {t('승인 완료')}
            </span>
          ) : doc.status === 'REJECTED' ? (
            <span className="text-rose-500 font-bold text-[11px]">
              {t('반려')}
            </span>
          ) : doc.status === 'WITHDRAWN' ? (
            <span className="text-neutral-400 font-bold text-[11px]">
              {t('회수됨')}
            </span>
          ) : isMyTurn ? (
            <span className="text-amber-500 dark:text-amber-400 font-bold text-[11px] flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              {t('내 차례')}
            </span>
          ) : iAlreadyApproved ? (
            <span className="text-neutral-400 text-[11px]">
              {t('내가 승인함')}
            </span>
          ) : (
            <span className="text-neutral-400 text-[11px]">
              {t('결재 대기')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
