'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkflowEngine, WorkflowDoc } from '@/hooks/useWorkflowEngine';
import ApprovalFormModal from '@/components/approval/ApprovalFormModal';
import { useApprovalDashboard } from '@/hooks/useApprovalDashboard';
import { toast } from 'sonner';
import EnterpriseHeader from '@/components/approval/enterprise/EnterpriseHeader';
import EnterpriseKpiCards from '@/components/approval/enterprise/EnterpriseKpiCards';
import EnterpriseDocCard from '@/components/approval/enterprise/EnterpriseDocCard';
import EnterpriseRejectModal from '@/components/approval/enterprise/EnterpriseRejectModal';

export default function EnterpriseApprovalPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { docs, loading, processApprovalStep } = useWorkflowEngine();
  const { handleCreateDocument } = useApprovalDashboard();

  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<WorkflowDoc | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleApproveClick = async (docId: string) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await processApprovalStep(docId, 'APPROVE');
    } catch (err) {
      toast.error('승인 처리 실패');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRejectClick = async (docId: string) => {
    if (!rejectReason.trim()) {
      toast.error('반려 사유를 입력해 주세요.');
      return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await processApprovalStep(docId, 'REJECT', rejectReason);
      setRejectReason('');
      setSelectedDoc(null);
    } catch (err) {
      toast.error('반려 처리 실패');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inProgressDocs = docs.filter(d => d.status === 'IN_PROGRESS');
  const completedDocs = docs.filter(d => d.status === 'COMPLETED');
  const rejectedDocs = docs.filter(d => d.status === 'REJECTED');

  return (
    <SubscriptionGuard moduleId="approval">
      <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 p-6 space-y-6">
        <EnterpriseHeader onOpenFormModal={() => setShowFormModal(true)} />

        {/* 요약 KPI */}
        <EnterpriseKpiCards
          inProgressCount={inProgressDocs.length}
          completedCount={completedDocs.length}
          rejectedCount={rejectedDocs.length}
        />

        {/* 엔터프라이즈 전결 문서 카드 목록 */}
        <div className="space-y-4">
          <h2 className="font-extrabold text-base text-gray-900 dark:text-white">{t('전결 승인 진행 문서함')}</h2>

          {loading ? (
            <div className="p-8 text-center text-gray-400 text-xs font-bold">{t('문서 로딩 중...')}</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {docs.map(docItem => (
                <EnterpriseDocCard
                  key={docItem.id}
                  docItem={docItem}
                  onApprove={handleApproveClick}
                  onOpenRejectModal={(item) => setSelectedDoc(item)}
                  isSubmitting={isSubmitting}
                />
              ))}

              {docs.length === 0 && (
                <div className="col-span-full p-12 text-center bg-white dark:bg-neutral-900 border border-dashed border-gray-300 dark:border-neutral-800 rounded-2xl text-gray-400 text-sm font-bold">
                  {t('등록된 엔터프라이즈 자동 전결 기안 문서가 없습니다.')}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 반려 사유 입력 모달 */}
        <EnterpriseRejectModal
          selectedDoc={selectedDoc}
          rejectReason={rejectReason}
          onRejectReasonChange={setRejectReason}
          onClose={() => setSelectedDoc(null)}
          onConfirmReject={handleRejectClick}
          isSubmitting={isSubmitting}
        />

        {/* 신규 자동 전결 기안 모달 */}
        <ApprovalFormModal
          isOpen={showFormModal}
          onClose={() => setShowFormModal(false)}
          onSubmit={async (data, line) => {
            await handleCreateDocument(data, line);
            setShowFormModal(false);
          }}
          appUser={appUser}
        />
      </div>
    </SubscriptionGuard>
  );
}
