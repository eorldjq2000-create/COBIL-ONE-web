"use client";

import React, { useEffect } from 'react';
import { X, Send } from 'lucide-react';
import { ApprovalStep } from '@/hooks/usePurchaseOrders';
import { useLanguage } from "@/contexts/LanguageContext";
import { DOC_TYPES, LEAVE_TYPES } from './approval-form/constants';
import { ApproverLineSelector } from './approval-form/ApproverLineSelector';
import { LeaveFormSection } from './approval-form/LeaveFormSection';
import { GeneralFormSection } from './approval-form/GeneralFormSection';
import { useApprovalFormData } from './approval-form/useApprovalFormData';
import { useApprovalFormSubmit } from './approval-form/useApprovalFormSubmit';
import { createApprovalDocAction } from '@/hooks/approval-dashboard/approvalActions';
import ModalPortal from '@/components/common/ModalPortal';
import { HrLeaveFormModal } from '@/components/hr/HrLeaveFormModal';
import { toast } from 'sonner';

interface ApprovalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit?: (data: any, approvalLine: ApprovalStep[]) => Promise<void>;
  appUser: any;
}

export default function ApprovalFormModal({
  isOpen,
  onClose,
  onSubmit,
  appUser
}: ApprovalFormModalProps) {
  const { t } = useLanguage();
  const effectiveSubmit = onSubmit || (async (data: any, line: ApprovalStep[]) => {
    await createApprovalDocAction(data, line, appUser);
  });

  const {
    availableStaff,
    selectedApproverIds,
    setSelectedApproverIds,
    handleApproverSelect,
    handleRemoveApprover,
    idempotencyKey
  } = useApprovalFormData(isOpen, appUser);

  const {
    docType,
    setDocType,
    accountCode,
    setAccountCode,
    title,
    setTitle,
    content,
    setContent,
    amount,
    setAmount,
    leaveType,
    setLeaveType,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    reason,
    setReason,
    leaveHours,
    setLeaveHours,
    isEnterpriseAuto,
    setIsEnterpriseAuto,
    fileAttachmentUrl,
    setFileAttachmentUrl,
    processing,
    handleSubmit
  } = useApprovalFormSubmit({
    appUser,
    onSubmit: effectiveSubmit,
    onClose,
    availableStaff,
    selectedApproverIds,
    idempotencyKey
  });

  const appUserName = appUser?.user_name;
  useEffect(() => {
    if (docType === '휴가신청서') {
      const selectedLeaveLabel = LEAVE_TYPES.find(l => l.id === leaveType)?.label || '';
      setTitle(`${appUserName || '기안자'} 휴가 신청 (${selectedLeaveLabel})`);
    } else {
      setTitle('');
    }
  }, [docType, leaveType, appUserName, setTitle]);

  if (!isOpen) return null;

  // 휴가는 결재 엔진(발주·재고 전용, 휴가는 503) 대신 PG 본인 신청으로 간다. 승인·반려는 인사 > 휴가의 휴가 승인 전이(PGR166)
  if (docType === '휴가신청서') {
    return (
      <HrLeaveFormModal
        isOpen
        mode="submit"
        onClose={() => setDocType('기안서')}
        onSubmit={() => { toast.success(t('휴가를 신청했습니다. 승인은 인사 > 휴가에서 진행됩니다.')); onClose(); }}
      />
    );
  }

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h2 className="font-extrabold text-lg text-gray-900 dark:text-white flex items-center gap-2">
            {t('📝 신규 전자결재 기안 등록')}
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} aria-label="approval-form" className="p-5 flex-1 overflow-y-auto custom-scrollbar space-y-4 max-h-[75vh]">
          <div>
            <label htmlFor="approvalformmodal-select-1" className="text-xs text-gray-400 font-bold block mb-1">{t('결재 문서 양식 *')}</label>
            <select id="approvalformmodal-select-1"
              value={docType}
              onChange={e => setDocType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
            >
              {DOC_TYPES.map(doc => (
                <option key={doc} value={doc}>{t(doc)}</option>
              ))}
            </select>
          </div>

          <ApproverLineSelector
            availableStaff={availableStaff}
            selectedApproverIds={selectedApproverIds}
            onSelectApprover={handleApproverSelect}
            onRemoveApprover={handleRemoveApprover}
            userBranch={appUser?.branch}
          />

          {docType === '휴가신청서' ? (
            <LeaveFormSection
              leaveType={leaveType}
              setLeaveType={setLeaveType}
              leaveHours={leaveHours}
              setLeaveHours={setLeaveHours}
              startDate={startDate}
              setStartDate={setStartDate}
              endDate={endDate}
              setEndDate={setEndDate}
              reason={reason}
              setReason={setReason}
            />
          ) : (
            <GeneralFormSection
              title={title}
              setTitle={setTitle}
              amount={amount}
              setAmount={setAmount}
              isEnterpriseAuto={isEnterpriseAuto}
              setIsEnterpriseAuto={setIsEnterpriseAuto}
              content={content}
              setContent={setContent}
              fileAttachmentUrl={fileAttachmentUrl}
              setFileAttachmentUrl={setFileAttachmentUrl}
              docType={docType}
              accountCode={accountCode}
              setAccountCode={setAccountCode}
            />
          )}

          <div className="flex gap-3 pt-2 pb-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={processing}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-500/20 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {processing ? "기안 제출 중..." : "결재 기안"}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
