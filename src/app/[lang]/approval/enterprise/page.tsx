'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, FileCheck, CheckCircle2, XCircle, ChevronRight, ShieldCheck, DollarSign, UserCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkflowEngine, WorkflowDoc, ApprovalStep } from '@/hooks/useWorkflowEngine';
import ApprovalFormModal from '@/components/approval/ApprovalFormModal';
import { useApprovalDashboard } from '@/hooks/useApprovalDashboard';
import { toast } from 'sonner';

export default function EnterpriseApprovalPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const { docs, loading, processApprovalStep } = useWorkflowEngine();
  const { handleCreateDocument } = useApprovalDashboard();

  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<WorkflowDoc | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 직급별 한글 라벨 맵
  const RANK_LABELS: Record<string, string> = {
    TIM_JANG: '팀장 승인',
    BU_JANG: '부장 승인 (500만↑)',
    ISA: '임원/이사 (3,000만↑)',
    DAE_PYO: '대표이사 전결 (1억↑)',
  };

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
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <Link href="/approval" className="p-2.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition">
              <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-gray-200" />
            </Link>
            <div>
              <h1 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-6 h-6 text-purple-600" />
                {t('엔터프라이즈 자동 전결 승인 (Enterprise Multi-Step Approval)')}
              </h1>
              <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
                {t('금액 기준(500만/3,000만/1억 이상) 다단계 전결선 자동 생성 및 직인 승인 엔진')}
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowFormModal(true)}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md shadow-purple-500/20 flex items-center gap-1.5 transition"
          >
            <FileCheck className="w-4 h-4" />
            {t('자동 전결 기안 등록')}
          </button>
        </header>

        {/* 요약 KPI */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('진행 중 (IN_PROGRESS)')}</span>
              <span className="text-xl font-extrabold text-purple-600 dark:text-purple-400">{inProgressDocs.length}{t('건')}</span>
            </div>
            <div className="p-3 bg-purple-50 dark:bg-purple-950/30 text-purple-600 rounded-xl">
              <FileCheck className="w-6 h-6" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('최종 승인 (COMPLETED)')}</span>
              <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{completedDocs.length}{t('건')}</span>
            </div>
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between shadow-sm">
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-neutral-400 block">{t('반려 (REJECTED)')}</span>
              <span className="text-xl font-extrabold text-rose-600 dark:text-rose-400">{rejectedDocs.length}{t('건')}</span>
            </div>
            <div className="p-3 bg-rose-50 dark:bg-rose-950/30 text-rose-600 rounded-xl">
              <XCircle className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* 엔터프라이즈 전결 문서 카드 목록 */}
        <div className="space-y-4">
          <h2 className="font-extrabold text-base text-gray-900 dark:text-white">{t('전결 승인 진행 문서함')}</h2>

          {loading ? (
            <div className="p-8 text-center text-gray-400 text-xs font-bold">{t('문서 로딩 중...')}</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {docs.map(docItem => (
                <div key={docItem.id} className="p-5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-[10px] font-extrabold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-md">
                        {t('기안자:')} {docItem.requester_name}
                      </span>
                      <h3 className="font-extrabold text-gray-900 dark:text-white text-base mt-1">{docItem.doc_title}</h3>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                      docItem.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' :
                      docItem.status === 'REJECTED' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400' :
                      'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400 animate-pulse'
                    }`}>
                      {docItem.status === 'COMPLETED' ? '최종 승인' : docItem.status === 'REJECTED' ? '반려됨' : `${docItem.current_step_order}단계 진행 중`}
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
                      {docItem.approval_line.map((step, sIdx) => {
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
                        onClick={() => docItem.id && handleApproveClick(docItem.id)}
                        disabled={isSubmitting}
                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {t('현재 단계 승인 (직인)')}
                      </button>
                      <button
                        onClick={() => setSelectedDoc(docItem)}
                        disabled={isSubmitting}
                        className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        {t('반려 처리')}
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {docs.length === 0 && (
                <div className="col-span-full p-12 text-center bg-white dark:bg-neutral-900 border border-dashed border-gray-300 dark:border-neutral-800 rounded-2xl text-gray-400 text-sm font-bold">
                  등록된 엔터프라이즈 자동 전결 기안 문서가 없습니다.
                </div>
              )}
            </div>
          )}
        </div>

        {/* 반려 사유 입력 모달 */}
        {selectedDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4">
              <h3 className="font-extrabold text-base text-gray-900 dark:text-white flex items-center gap-2">
                <XCircle className="w-5 h-5 text-rose-600" />
                결재 문서 반려 ({selectedDoc.doc_title})
              </h3>

              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">{t('반려 사유 *')}</label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={3}
                  placeholder={t('반려 사유를 기재해 주세요.')}
                  className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setSelectedDoc(null)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-bold text-gray-600 border border-gray-200 dark:border-neutral-800 rounded-xl hover:bg-gray-100 transition disabled:opacity-50"
                >
                  {t('취소')}
                </button>
                <button
                  type="button"
                  onClick={() => selectedDoc.id && handleRejectClick(selectedDoc.id)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-sm transition disabled:opacity-50"
                >
                  {isSubmitting ? "처리 중..." : t('반려 확정')}
                </button>
              </div>
            </div>
          </div>
        )}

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
