"use client";

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FastForward } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { RankWeight, type RankType } from '@/constants/rankWeight';
import { toast } from 'sonner';
import WorkflowApprovalStampBox from '@/components/workflow/WorkflowApprovalStampBox';
import ApprovalCommentHistory from './ApprovalCommentHistory';
import ApprovalActionFooter from './ApprovalActionFooter';

interface ApprovalDetailModalProps {
  selectedDoc: any | null;
  onClose: () => void;
  comment: string;
  setComment: (val: string) => void;
  onProcess: (id: string, action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => Promise<void>;
  onReserve: (id: string) => Promise<void>;
  appUser: any;
}

export default function ApprovalDetailModal({
  selectedDoc,
  onClose,
  comment,
  setComment,
  onProcess,
  onReserve,
  appUser
}: ApprovalDetailModalProps) {
  const { t, formatCurrency } = useLanguage();
  const [processing, setProcessing] = useState(false);

  if (!selectedDoc) return null;

  const canReserve = selectedDoc?.status === 'PENDING' && selectedDoc?.approval_line?.some(
    (s: any, idx: number) => idx > selectedDoc.current_step_index && s.uid === appUser?.uid && !s.is_auto_approved
  );
  
  const currentStepUid = selectedDoc?.approval_line?.[selectedDoc.current_step_index]?.uid;
  const isMyTurn = currentStepUid === appUser?.uid;
  const uRank = (appUser?.rank as RankType) || '사원';
  const isBranchManager = (appUser?.rank === '지점장' || (RankWeight[uRank] ?? 10) >= 50) && appUser?.branch === selectedDoc?.branch;
  const isHQAdmin = (RankWeight[uRank] ?? 10) >= 50 || appUser?.role === 'master';
  const hoursPending = selectedDoc?.pending_since ? (Date.now() - new Date(selectedDoc.pending_since).getTime()) / 3600000 : 0;
  const isTimeout = hoursPending >= 24;
  
  const canProcess = selectedDoc?.status === 'PENDING' && (isMyTurn || isBranchManager || isHQAdmin || isTimeout);

  const handleAction = async (action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => {
    if (!selectedDoc || processing) return;

    if (action === "REJECTED") {
      if (!comment.trim()) {
        toast.error("반려 시에는 결재 의견(반려 사유)을 입력해 주세요.");
        return;
      }
      if (!confirm("정말 이 결재 문서를 반려하시겠습니까? 반려 처리 후에는 되돌릴 수 없습니다.")) {
        return;
      }
    }

    setProcessing(true);
    try {
      await onProcess(selectedDoc.id, action, signatureDataUrl);
    } finally {
      setProcessing(false);
    }
  };

  const handleReserve = async () => {
    if (!selectedDoc || processing) return;
    setProcessing(true);
    try {
      await onReserve(selectedDoc.id);
      onClose();
    } finally {
      setProcessing(false);
    }
  };

  const stampSteps = (selectedDoc.approval_line || [
    {
      role_title: '기안',
      approver_name: selectedDoc.requester_name || '기안자',
      status: 'APPROVED',
      approved_at: typeof selectedDoc.created_at === 'string' ? selectedDoc.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
      stamp_url: appUser?.stamp_url
    },
    {
      role_title: '승인',
      approver_name: selectedDoc.approver_name || '대표',
      status: selectedDoc.status === 'APPROVED' ? 'APPROVED' : selectedDoc.status === 'REJECTED' ? 'REJECTED' : 'PENDING',
      approved_at: selectedDoc.status === 'APPROVED' ? new Date().toISOString().slice(0, 10) : undefined
    }
  ]).map((step: any) => ({
    role_title: step.rank || step.role_title || '결재',
    approver_name: step.actual_approver_name || step.name || step.approver_name || '결재자',
    status: step.status === 'SKIPPED' ? 'SKIPPED' : (step.is_auto_approved && step.status === 'PENDING' ? 'RESERVED' : (step.status || 'PENDING')),
    skip_reason: step.skip_reason,
    approved_at: step.actedAt || (step.status === 'APPROVED' ? new Date().toISOString().slice(0, 10) : undefined),
    stamp_url: step.stamp_url || (step.uid === appUser?.uid ? appUser?.stamp_url : undefined)
  }));

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] border border-gray-200 dark:border-neutral-800 overflow-hidden flex flex-col animate-in zoom-in-95">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850 shrink-0 bg-gray-50/50 dark:bg-neutral-950/50">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-650 dark:text-indigo-400 rounded-md text-[10px] font-black">
              {selectedDoc.doc_type}
            </span>
            <h3 className="font-extrabold text-base text-gray-900 dark:text-white truncate max-w-[300px]">
              {selectedDoc.title}
            </h3>
          </div>
          <button 
            onClick={onClose} 
            className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition rounded-lg hover:bg-gray-100 dark:hover:bg-neutral-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 flex-1 overflow-y-auto custom-scrollbar">
          <div className="grid grid-cols-2 gap-3 text-xs bg-gray-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-gray-150 dark:border-neutral-800 font-bold">
            <div className="flex justify-between"><span className="text-gray-400">{t('기안자:') || '기안자:'}</span> <span className="text-gray-800 dark:text-white">{selectedDoc.requester_name}</span></div>
            <div className="flex justify-between"><span className="text-gray-400">{t('결재자:') || '결재자:'}</span> <span className="text-gray-800 dark:text-white">{selectedDoc.approval_line?.length > 0 ? (t('다중 결재선 적용') || "다중 결재선 적용") : selectedDoc.approver_name}</span></div>
            {selectedDoc.amount && (
              <div className="col-span-2 flex justify-between border-t border-gray-200/50 dark:border-neutral-800 pt-2 mt-2">
                <span className="text-gray-400">{t('청구 금액:') || '청구 금액:'}</span> 
                <span className="font-mono text-sm text-indigo-600 dark:text-indigo-400">{formatCurrency(selectedDoc.amount)}</span>
              </div>
            )}
          </div>

          <div className="pt-2">
            <WorkflowApprovalStampBox
              docId={selectedDoc.id}
              docTitle={selectedDoc.title || selectedDoc.doc_type || '결재 문서'}
              docStatus={selectedDoc.status}
              steps={stampSteps}
            />
          </div>

          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">{t('기안 상세 내용') || '기안 상세 내용'}</label>
            <div className="p-3 bg-gray-50 dark:bg-neutral-950 rounded-xl text-xs text-gray-700 dark:text-neutral-300 leading-relaxed border border-gray-150 dark:border-neutral-800 whitespace-pre-wrap min-h-24">
              {selectedDoc.content || t('기재된 상세 내용이 없습니다.')}
            </div>
          </div>

          <ApprovalCommentHistory comments={selectedDoc.comments} />

          {canReserve && (
            <div className="border-t dark:border-neutral-800 pt-4">
              <button 
                onClick={handleReserve}
                disabled={processing}
                className="w-full py-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/60 text-indigo-650 dark:text-indigo-400 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <FastForward className="w-4 h-4" /> {processing ? '예약 처리 중...' : (t('미리 승인 예약하기') || '미리 승인 예약하기')}
              </button>
            </div>
          )}

          {selectedDoc.status === 'PENDING' && !canProcess && !canReserve && (
            <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-bold text-center">
              ⏳ 현재 결재 대기 순번이 아닙니다 (현재 결재 담당자: {selectedDoc.approval_line?.[selectedDoc.current_step_index]?.name || selectedDoc.approver_name || '다음 승인권자'}).
            </div>
          )}
        </div>

        {canProcess && (
          <ApprovalActionFooter
            comment={comment}
            setComment={setComment}
            processing={processing}
            onAction={handleAction}
          />
        )}
      </div>
    </div>,
    document.body
  );
}
