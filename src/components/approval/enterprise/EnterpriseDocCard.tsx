'use client';

import React from 'react';
import { DollarSign, UserCheck, XCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { WorkflowDoc } from '@/hooks/useWorkflowEngine';

interface EnterpriseDocCardProps {
  docItem: WorkflowDoc;
  onApprove: (docId: string) => void;
  onOpenRejectModal: (docItem: WorkflowDoc) => void;
  isSubmitting: boolean;
}

const RANK_LABELS: Record<string, string> = {
  TIM_JANG: '팀장 승인',
  BU_JANG: '부장 승인 (500만↑)',
  ISA: '임원/이사 (3,000만↑)',
  DAE_PYO: '대표이사 전결 (1억↑)',
};

export default function EnterpriseDocCard({
  docItem,
  onApprove,
  onOpenRejectModal,
  isSubmitting
}: EnterpriseDocCardProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="p-5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-4">
      <div className="flex justify-between items-start">
        <div>
          <span className="text-[10px] font-extrabold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-md">
            {t('기안자:')} {docItem.requester_name}
          </span>
          <h3 className="font-extrabold text-gray-900 dark:text-white text-base mt-1">{docItem.doc_title}</h3>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
          docItem.status === 'COMPLETED' || docItem.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' :
          docItem.status === 'REJECTED' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400' :
          'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400 animate-pulse'
        }`}>
          {docItem.status === 'COMPLETED' || docItem.status === 'APPROVED' ? '최종 승인' : docItem.status === 'REJECTED' ? '반려됨' : `${docItem.current_step_order || 1}단계 진행 중`}
        </span>
      </div>

      <div className="flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-300">
        <DollarSign className="w-4 h-4 text-emerald-600" />
        <span>결재 요청 금액: {formatCurrency(docItem.total_amount || 0)}</span>
      </div>

      {/* 직인 도장 다단계 결재선 타임라인 */}
      <div className="border border-gray-100 dark:border-neutral-800 rounded-xl p-3 bg-gray-50/50 dark:bg-neutral-800/20 space-y-2">
        <span className="text-[11px] font-bold text-gray-400 block">{t('금액 자동 반영 결재선')}</span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(docItem.approval_line || []).map((step, sIdx) => {
            const isCurrent = docItem.status === 'IN_PROGRESS' && docItem.current_step_order === step.stepOrder;
            const isPassed = step.status === 'APPROVED';
            const isFailed = step.status === 'REJECTED';

            return (
              <div key={sIdx} className={`p-2 rounded-xl border text-center relative ${
                isPassed ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700' :
                isFailed ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/20 text-rose-700' :
                isCurrent ? 'border-purple-500 bg-purple-50/40 dark:bg-purple-950/20 text-purple-700 ring-2 ring-purple-500/20' :
                'border-gray-200 dark:border-neutral-800 text-gray-400'
              }`}>
                <div className="text-[10px] font-bold opacity-75">{step.stepOrder}단계</div>
                <div className="text-xs font-extrabold truncate">{RANK_LABELS[step.approverRank] || step.approverRank}</div>
                <div className="text-[9px] mt-1 font-bold">
                  {isPassed ? '✓ 승인완료' : isFailed ? '✕ 반려' : isCurrent ? '⏳ 결재차례' : '대기'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 승인/반려 조치 버튼 */}
      {docItem.status === 'IN_PROGRESS' && (
        <div className="pt-2 flex gap-2">
          <button
            onClick={() => docItem.id && onApprove(docItem.id)}
            disabled={isSubmitting}
            className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center justify-center gap-1 disabled:opacity-50"
          >
            <UserCheck className="w-3.5 h-3.5" />
            {t('현재 단계 승인 (직인)')}
          </button>
          <button
            onClick={() => onOpenRejectModal(docItem)}
            disabled={isSubmitting}
            className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center justify-center gap-1 disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5" />
            {t('반려 처리')}
          </button>
        </div>
      )}
    </div>
  );
}
