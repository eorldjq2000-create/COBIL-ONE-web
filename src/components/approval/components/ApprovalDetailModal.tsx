"use client";

import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FastForward } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import { RankWeight, type RankType } from '@/constants/rankWeight';
import { toast } from 'sonner';
import { useConfirm } from '@/components/common/confirm/useConfirm';
import WorkflowApprovalStampBox from '@/components/workflow/WorkflowApprovalStampBox';
import ApprovalCommentHistory from './ApprovalCommentHistory';
import ApprovalActionFooter from './ApprovalActionFooter';
import ApprovalDocInfoGrid from './ApprovalDocInfoGrid';
import ApprovalDetailModalHeader from './ApprovalDetailModalHeader';
import ApprovalIntegrityBadge from './ApprovalIntegrityBadge';
import DigitalStampUploaderModal from '@/components/user/DigitalStampUploaderModal';
import { useApprovalWithdraw } from '@/hooks/approval/useApprovalWithdraw';
import { ApprovalPolicyConfig } from '@/types/approvalPolicy';

interface ApprovalDetailModalProps {
  selectedDoc: any | null; onClose: () => void;
  comment: string; setComment: (val: string) => void;
  onProcess: (id: string, action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => Promise<void>;
  onReserve: (id: string) => Promise<void>;
  appUser: any; policy?: ApprovalPolicyConfig;
}

export default function ApprovalDetailModal({
  selectedDoc, onClose, comment, setComment,
  onProcess, onReserve, appUser, policy,
}: ApprovalDetailModalProps) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const [processing, setProcessing] = useState(false);
  const [showStampModal, setShowStampModal] = useState(false);
  const [currentUserStampUrl, setCurrentUserStampUrl] = useState<string>(appUser?.stamp_url || '');
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const { canWithdraw, onWithdraw, isWithdrawing } = useApprovalWithdraw(selectedDoc, appUser, onClose);

  if (!selectedDoc) return null;

  const isApprovedOrCompleted = selectedDoc?.status === 'COMPLETED' || selectedDoc?.status === 'APPROVED';

  const canReserve = selectedDoc?.status === 'PENDING' && selectedDoc?.approval_line?.some(
    (s: any, idx: number) => idx > selectedDoc.current_step_index && s.uid === appUser?.uid && !s.is_auto_approved
  );
  
  const currentStepUid = selectedDoc?.approval_line?.[selectedDoc.current_step_index]?.uid;
  const isMyTurn = currentStepUid === appUser?.uid;
  const uRank = (appUser?.rank as RankType) || '사원';
  const isBranchManager = (appUser?.rank === '지점장' || (RankWeight[uRank] ?? 10) >= 50) && appUser?.branch === selectedDoc?.branch;
  const isHQAdmin = (RankWeight[uRank] ?? 10) >= 50 || appUser?.role === 'master';
  const hoursPending = selectedDoc?.pending_since ? (Date.now() - new Date(selectedDoc.pending_since).getTime()) / 3600000 : 0;
  const canProcess = selectedDoc?.status === 'PENDING' && (
    isMyTurn || isBranchManager || isHQAdmin || hoursPending >= 24 || selectedDoc?.id?.startsWith('demo-')
  );

  const handleAction = async (action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => {
    if (!selectedDoc || processing || !canProcess) return;
    if (action === "REJECTED") {
      if (policy?.requireCommentOnReject !== false && !comment.trim()) {
        toast.error(t("반려 시에는 결재 의견(반려 사유)을 입력해 주세요.") || "반려 시에는 결재 의견(반려 사유)을 입력해 주세요.");
        return;
      }
      if (!(await confirm({ message: t("정말 이 결재 문서를 반려하시겠습니까? 반려 처리 후에는 되돌릴 수 없습니다."), danger: true }))) return;
    }

    setProcessing(true);
    try {
      await onProcess(selectedDoc.id, action, signatureDataUrl);
    } finally {
      setProcessing(false);
    }
  };

  const handleSaveStamp = async (stampUrl: string, metadata: { isOcrVerified: boolean; extractedText: string }) => {
    if (!appUser?.uid || !appUser?.company_code) return;
    try {
      const res = await fetch("/api/workflow/stamp/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_uid: appUser.uid, user_role: appUser.role || "STAFF", target_type: "PERSONAL",
          stamp_url: stampUrl, stamp_verified: metadata.isOcrVerified, extracted_name: metadata.extractedText,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "직인 등록 실패");
      setCurrentUserStampUrl(stampUrl);
      if (appUser) appUser.stamp_url = stampUrl;
      toast.success(t("전자 직인/도장이 성공적으로 등록되었습니다!") || "전자 직인/도장이 성공적으로 등록되었습니다!");
      setShowStampModal(false);
    } catch (err: any) {
      toast.error(err.message || "도장 저장 처리 중 오류 발생");
    }
  };

  const stampSteps = (selectedDoc.approval_line || [
    {
      role_title: '기안', approver_name: selectedDoc.requester_name || '기안자', status: 'APPROVED',
      approved_at: typeof selectedDoc.created_at === 'string' ? selectedDoc.created_at.slice(0, 10) : toKstDateString(),
      stamp_url: selectedDoc.requester_stamp_url || (
        selectedDoc.requester_uid === appUser?.uid ? (currentUserStampUrl || appUser?.stamp_url) : undefined
      ),
    },
    {
      role_title: '승인', approver_name: selectedDoc.approver_name || '대표',
      status: selectedDoc.status === 'APPROVED' ? 'APPROVED' : selectedDoc.status === 'REJECTED' ? 'REJECTED' : 'PENDING',
      approved_at: selectedDoc.status === 'APPROVED' ? toKstDateString() : undefined,
    },
  ]).map((step: any, index: number) => ({
    role_title: step.rank || step.role_title || (index === 0 ? '기안' : '결재'),
    approver_name: step.actual_approver_name || step.name || step.approver_name || (
      index === 0 ? (selectedDoc.requester_name || '기안자') : '결재자'
    ),
    status: step.status === 'SKIPPED' ? 'SKIPPED' : (
      step.is_auto_approved && step.status === 'PENDING' ? 'RESERVED' : (step.status || 'PENDING')
    ),
    skip_reason: step.skip_reason,
    approved_at: step.actedAt || (step.status === 'APPROVED' ? toKstDateString() : undefined),
    stamp_url: step.stamp_url || (
      index === 0
        ? (selectedDoc.requester_stamp_url || (selectedDoc.requester_uid === appUser?.uid ? (currentUserStampUrl || appUser?.stamp_url) : undefined))
        : (step.uid === appUser?.uid ? (currentUserStampUrl || appUser?.stamp_url) : undefined)
    ),
  }));

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in print:p-0 print:bg-white print:static">
      <DigitalStampUploaderModal isOpen={showStampModal} onClose={() => setShowStampModal(false)} targetName={appUser?.user_name || "사용자"} onSaveStamp={handleSaveStamp} />

      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] border border-gray-200 dark:border-neutral-800 overflow-hidden flex flex-col animate-in zoom-in-95 print:shadow-none print:border-none print:max-h-none print:w-full print:max-w-none">
        <ApprovalDetailModalHeader
          docType={selectedDoc.doc_type}
          title={selectedDoc.title}
          onClose={onClose}
          getPrintElement={() => bodyRef.current}
          docNumber={selectedDoc.id}
          integrity={isApprovedOrCompleted ? (
            <ApprovalIntegrityBadge approvalId={selectedDoc.id} enabled={isApprovedOrCompleted} />
          ) : undefined}
        />

        <div
          ref={bodyRef}
          data-pdf-expand="true"
          className="p-5 space-y-4 flex-1 overflow-y-auto custom-scrollbar print:overflow-visible print:p-0 print:pt-4"
        >
          <ApprovalDocInfoGrid requesterName={selectedDoc.requester_name} approverName={selectedDoc.approver_name} hasMultiLine={selectedDoc.approval_line?.length > 0} amount={selectedDoc.amount} />
          <div className="pt-2">
            <WorkflowApprovalStampBox
              docId={selectedDoc.id}
              docTitle={selectedDoc.title || selectedDoc.doc_type || '결재 문서'}
              docStatus={selectedDoc.status}
              steps={stampSteps}
              wormHash={selectedDoc.content_hash || undefined}
            />
          </div>
          <div>
            <label className="text-xs text-gray-400 font-bold block mb-1">{t('기안 상세 내용') || '기안 상세 내용'}</label>
            <div className="p-3 bg-gray-50 dark:bg-neutral-950 rounded-xl text-xs text-gray-700 dark:text-neutral-300 leading-relaxed border border-gray-150 dark:border-neutral-800 whitespace-pre-wrap min-h-24 print:bg-white print:border-slate-300 print:text-black">
              {selectedDoc.content || t('기재된 상세 내용이 없습니다.')}
            </div>
          </div>
          <div className="print:hidden"><ApprovalCommentHistory comments={selectedDoc.comments} /></div>
          {canReserve && (
            <div className="border-t dark:border-neutral-800 pt-4 print:hidden">
              <button onClick={async () => { setProcessing(true); try { await onReserve(selectedDoc.id); onClose(); } finally { setProcessing(false); } }} disabled={processing} className="w-full py-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/60 text-indigo-650 dark:text-indigo-400 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-50">
                <FastForward className="w-4 h-4" /> {processing ? '예약 처리 중...' : (t('미리 승인 예약하기') || '미리 승인 예약하기')}
              </button>
            </div>
          )}
          {selectedDoc.status === 'PENDING' && !canProcess && !canReserve && (
            <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-bold text-center print:hidden">
              ⏳ 현재 결재 대기 순번이 아닙니다 (담당: {selectedDoc.approval_line?.[selectedDoc.current_step_index]?.name || selectedDoc.approver_name || '다음 승인권자'}).
            </div>
          )}
        </div>

        {(canProcess || canWithdraw) && (
          <div className="print:hidden">
            <ApprovalActionFooter
              comment={comment} setComment={setComment}
              processing={processing || isWithdrawing}
              onAction={handleAction} policy={policy}
              docAmount={selectedDoc?.amount} docType={selectedDoc?.doc_type}
              userStampUrl={currentUserStampUrl || appUser?.stamp_url}
              userName={appUser?.user_name}
              onOpenStampUploader={() => setShowStampModal(true)}
              canWithdraw={canWithdraw} onWithdraw={onWithdraw}
            />
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
