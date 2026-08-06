"use client";

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, FileCheck, CheckCircle2, XCircle, Clock, AlertTriangle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { useWorkflowEngine, buildApprovalLineByAmount } from '@/hooks/useWorkflowEngine';
import WorkflowApprovalStampBox from "@/components/workflow/WorkflowApprovalStampBox";
import { toast } from 'sonner';

export default function EnterpriseApprovalPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { docs, loading, isSubmitting, processApprovalStep } = useWorkflowEngine();
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [comment, setComment] = useState('');

  const handleAction = async (action: 'APPROVE' | 'REJECT') => {
    if (!selectedDocId) return;
    await processApprovalStep(selectedDocId, action, comment);
    setSelectedDocId(null);
    setComment('');
  };

  return (
    <SubscriptionGuard moduleId="approval">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center gap-3">
          <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('엔터프라이즈 다단계 전결 승인 시스템')}</h1>
            <p className="text-xs text-neutral-400">{t('기안 금액 및 직급(팀장-부장-이사-대표이사) 기반 자동 전결 결재선 파이프라인')}</p>
          </div>
        </header>

        {loading ? (
          <div className="p-8 text-center text-slate-400 font-bold">{t('결재문서 목록을 불러오는 중...')}</div>
        ) : (
          <div className="space-y-4">
            {docs.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 text-neutral-400">
                {t('현재 진행 중인 결재 문서가 없습니다.')}
              </div>
            ) : (
              docs.map((d) => (
                <div key={d.id} className="p-5 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-4 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-neutral-800 pb-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-blue-500/10 text-blue-500 rounded-xl">
                        <FileCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-slate-800 dark:text-white">{d.doc_title}</h3>
                        <p className="text-xs text-slate-400">{t('기안자')}: {d.requester_name}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-blue-600">₩{(d.total_amount || 0).toLocaleString()}</span>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        d.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' :
                        d.status === 'REJECTED' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300' :
                        'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 animate-pulse'
                      }`}>
                        {d.status === 'COMPLETED' ? t('최종 승인 완료') : d.status === 'REJECTED' ? t('반려됨') : t('결재 진행 중')}
                      </span>
                    </div>
                  </div>

                  {/* 도장/직인 서명 결재인 서식 박스 */}
                  <div className="pt-2">
                    <WorkflowApprovalStampBox
                      docId={d.id || "DOC-ENTERPRISE-01"}
                      docTitle={d.doc_title}
                      steps={d.approval_line.map(step => ({
                        role_title: step.approverRank === 'TIM_JANG' ? '팀장' : step.approverRank === 'BU_JANG' ? '부장' : step.approverRank === 'ISA' ? '이사' : '대표이사',
                        approver_name: step.approverName || (step.approverRank === 'TIM_JANG' ? '김팀장' : step.approverRank === 'BU_JANG' ? '이부장' : step.approverRank === 'ISA' ? '박이사' : '최대표'),
                        status: step.status === 'APPROVED' ? 'APPROVED' : step.status === 'REJECTED' ? 'REJECTED' : 'PENDING',
                        approved_at: step.actedAt ? String(step.actedAt) : undefined,
                      }))}
                    />
                  </div>

                  {/* 다단계 직급 결재선 시각화 */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-500 flex items-center gap-1">
                      <ShieldCheck className="w-4 h-4 text-slate-400" />
                      {t('자동 생성된 전결 결재선')} ({d.current_step_order} / {d.total_steps} {t('단계')})
                    </h4>
                    <div className="flex flex-wrap gap-2 items-center">
                      {d.approval_line.map((step, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <div className={`p-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                            step.status === 'APPROVED' ? 'bg-emerald-50/50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/20 dark:border-emerald-800 dark:text-emerald-400' :
                            step.status === 'REJECTED' ? 'bg-rose-50/50 border-rose-200 text-rose-700 dark:bg-rose-950/20 dark:border-rose-800 dark:text-rose-400' :
                            step.stepOrder === d.current_step_order ? 'bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-950/40 dark:border-blue-700 dark:text-blue-300 font-bold ring-2 ring-blue-500/20' :
                            'bg-slate-50 border-slate-200 text-slate-400 dark:bg-neutral-800 dark:border-neutral-700'
                          }`}>
                            <span className="font-bold">
                              {step.approverRank === 'TIM_JANG' ? t('1차: 팀장') :
                               step.approverRank === 'BU_JANG' ? t('2차: 부장') :
                               step.approverRank === 'ISA' ? t('3차: 이사') : t('최종: 대표이사')}
                            </span>
                            {step.status === 'APPROVED' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                            {step.status === 'REJECTED' && <XCircle className="w-3.5 h-3.5 text-rose-500" />}
                          </div>
                          {idx < d.approval_line.length - 1 && <span className="text-slate-300">➔</span>}
                        </div>
                      ))}
                    </div>
                  </div>

                  {d.status === 'IN_PROGRESS' && (
                    <div className="pt-2 flex justify-end">
                      <button
                        onClick={() => setSelectedDocId(d.id!)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow transition"
                      >
                        {t('결재 처리하기')}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* 결재 처리 모달 */}
        {selectedDocId && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white dark:bg-neutral-900 text-slate-800 dark:text-white rounded-3xl border border-slate-200 dark:border-neutral-800 p-6 space-y-4 text-xs shadow-xl">
              <h3 className="font-bold text-sm">{t('다단계 전결 결재 처리')}</h3>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t('결재 의견 또는 반려 사유를 입력하세요.')}
                className="w-full p-3 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none h-20"
              />
              <div className="flex gap-2">
                <button
                  disabled={isSubmitting}
                  onClick={() => handleAction('REJECT')}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl transition disabled:opacity-50"
                >
                  {t('반려')}
                </button>
                <button
                  disabled={isSubmitting}
                  onClick={() => handleAction('APPROVE')}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition disabled:opacity-50"
                >
                  {t('승인')}
                </button>
              </div>
              <button onClick={() => setSelectedDocId(null)} className="w-full py-2 text-slate-400 hover:text-slate-600 font-bold">{t('취소')}</button>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
