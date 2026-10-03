"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDateTime } from '@/lib/kst';
import { isParallelStep, stepProgress } from '@/lib/approval/lineHelpers';
import { CheckCircle2, Clock, Circle, XCircle } from 'lucide-react';
import type { MobileApprovalDoc } from '../types';

interface MobileApprovalLineProps {
  doc: MobileApprovalDoc;
  currentUserUid?: string;
}

export default function MobileApprovalLine({
  doc,
  currentUserUid,
}: MobileApprovalLineProps) {
  const { t } = useLanguage();
  const line = Array.isArray(doc.approval_line) ? doc.approval_line : [];
  const curIdx = doc.current_step_index ?? 0;

  return (
    <div className="space-y-2.5 py-1">
      <div className="text-xs font-bold text-neutral-400 flex items-center gap-1.5">
        <span>{t('결재선')}</span>
        <span className="text-[10px] font-mono text-neutral-500">
          ({line.length + 1}{t('단계')})
        </span>
      </div>

      <div className="space-y-2">
        {/* 0. 기안자 */}
        <div className="flex items-center justify-between text-xs p-2 rounded-xl bg-neutral-900/60 border border-neutral-800">
          <div className="flex items-center gap-2 truncate">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="font-bold text-neutral-200 truncate">
              {t('기안')} · {doc.requester_name || t('기안자')}
            </span>
            <span className="text-[10px] text-neutral-500 shrink-0">{doc.requester_rank || ''}</span>
          </div>
          <span className="text-[10px] text-neutral-500 font-mono shrink-0">
            {formatKstDateTime(doc.created_at).slice(5, 16)}
          </span>
        </div>

        {/* 1..N 단계 */}
        {line.map((step, idx) => {
          const isParallel = isParallelStep(step);
          const isCurrent = idx === curIdx && doc.status === 'PENDING';
          const isPassed = idx < curIdx || doc.status === 'APPROVED';

          if (isParallel) {
            const prog = stepProgress(step);
            const modeText = prog.mode === 'ALL' ? t('전원') : t('1인 이상');
            return (
              <div
                key={idx}
                className={`p-2.5 rounded-xl border ${
                  isCurrent ? 'bg-amber-950/20 border-amber-600/40' : 'bg-neutral-900/60 border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-1.5 truncate">
                    {prog.isComplete ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : isCurrent ? (
                      <Clock className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-neutral-600 shrink-0" />
                    )}
                    <span className="font-bold text-neutral-200">
                      {idx + 1}{t('단계')} {t('합의')}
                    </span>
                    <span className="text-[10px] px-1 rounded bg-neutral-800 text-neutral-400">
                      {modeText}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-amber-400 shrink-0">
                    {prog.approved}/{prog.total}
                  </span>
                </div>

                <div className="space-y-1 pl-4 border-l border-neutral-800 ml-2">
                  {step.approvers.map((appr, aIdx) => {
                    const isMe = appr.uid === currentUserUid;
                    const isAppr = appr.status === 'APPROVED';
                    const isRej = appr.status === 'REJECTED';
                    const isSkip = prog.mode === 'ANY' && prog.isComplete && appr.status === 'PENDING';

                    return (
                      <div key={aIdx} className="flex items-center justify-between text-xs py-0.5">
                        <div className="flex items-center gap-1 truncate">
                          <span className="text-[11px] text-neutral-300 truncate">
                            {appr.name || t('결재자')}
                          </span>
                          <span className="text-[10px] text-neutral-500">{appr.rank || ''}</span>
                          {isMe && (
                            <span className="text-[9px] px-1 rounded bg-amber-500/20 text-amber-400 font-bold">
                              {t('나')}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-neutral-400 font-mono shrink-0">
                          {isAppr ? `✓ ${t('승인')}` : isRej ? `✕ ${t('반려')}` : isSkip ? t('충족') : t('대기')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          }

          const s = step as { name?: string; user_name?: string; rank?: string; status?: string; actedAt?: unknown };
          const isDone = isPassed || s.status === 'APPROVED';
          const isRej = s.status === 'REJECTED';

          return (
            <div
              key={idx}
              className={`p-2 rounded-xl border flex items-center justify-between text-xs ${
                isCurrent ? 'bg-amber-950/20 border-amber-600/40' : 'bg-neutral-900/60 border-neutral-800'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : isRej ? (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                ) : isCurrent ? (
                  <Clock className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-neutral-600 shrink-0" />
                )}
                <span className="text-neutral-400 text-[11px] shrink-0">{idx + 1}{t('단계')}</span>
                <span className="font-bold text-neutral-200 truncate">
                  {s.name || s.user_name || t('결재자')}
                </span>
                <span className="text-[10px] text-neutral-500 shrink-0">{s.rank || ''}</span>
              </div>
              <span className={`text-[11px] font-medium shrink-0 ${
                isDone ? 'text-emerald-400' : isRej ? 'text-rose-400' : isCurrent ? 'text-amber-400' : 'text-neutral-500'
              }`}>
                {isDone ? t('승인') : isRej ? t('반려') : isCurrent ? t('진행 중') : t('대기')}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
