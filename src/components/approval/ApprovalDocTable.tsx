"use client";

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Clock, CheckCircle2, XCircle, FileText, Send, X, FastForward, UserCheck } from 'lucide-react';
import { RankWeight } from '@/contexts/AuthContext';
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

import WorkflowApprovalStampBox from '../workflow/WorkflowApprovalStampBox';

interface ApprovalDocTableProps {
  filteredDocs: any[];
  loading: boolean;
  selectedDoc: any | null;
  setSelectedDoc: (doc: any | null) => void;
  comment: string;
  setComment: (val: string) => void;
  onProcess: (id: string, action: "APPROVED" | "REJECTED") => Promise<void>;
  onReserve: (id: string) => Promise<void>;
  appUser: any;
}

export default function ApprovalDocTable({
  filteredDocs,
  loading,
  selectedDoc,
  setSelectedDoc,
  comment,
  setComment,
  onProcess,
  onReserve,
  appUser
}: ApprovalDocTableProps) {
  const { t, formatCurrency } = useLanguage();
  const [processing, setProcessing] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const STATUS_CONF: Record<string, { label: string; color: string; icon: any }> = {
    PENDING:  { label: t('app.stPending') || '결재중',   color: 'bg-yellow-150 text-yellow-750 dark:bg-yellow-950/30 dark:text-yellow-450', icon: Clock },
    APPROVED: { label: t('app.stApproved') || '승인완료', color: 'bg-green-150 text-green-750 dark:bg-green-950/30 dark:text-green-450',  icon: CheckCircle2 },
    REJECTED: { label: t('app.stRejected') || '반려',    color: 'bg-red-150 text-red-650 dark:bg-red-950/30 dark:text-red-450',      icon: XCircle },
  };

  const handleAction = async (action: "APPROVED" | "REJECTED") => {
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
      await onProcess(selectedDoc.id, action);
    } finally {
      setProcessing(false);
    }
  };

  const handleReserve = async () => {
    if (!selectedDoc || processing) return;
    setProcessing(true);
    try {
      await onReserve(selectedDoc.id);
      setSelectedDoc(null);
    } finally {
      setProcessing(false);
    }
  };

  const renderApprovalLineBadges = (line: any[], currentIndex: number) => {
    if (!line || line.length === 0) return <span className="text-gray-400">-</span>;
    return (
      <div className="flex items-center justify-center gap-1">
        {line.map((step, idx) => {
          let badgeColor = 'bg-gray-100 text-gray-500 border-gray-200 dark:bg-neutral-800 dark:text-gray-400 dark:border-neutral-700';
          let icon = null;
          
          if (step.status === 'APPROVED') {
            badgeColor = 'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800/50';
          } else if (step.status === 'SKIPPED') {
            badgeColor = 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50';
            icon = <FastForward className="w-3 h-3 inline mr-0.5" />;
          } else if (step.status === 'REJECTED') {
            badgeColor = 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800/50';
          } else if (step.is_auto_approved) {
            badgeColor = 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50';
            icon = <FastForward className="w-3 h-3 inline mr-0.5" />;
          } else if (idx === currentIndex) {
            badgeColor = 'bg-yellow-100 text-yellow-700 border-yellow-300 dark:bg-yellow-900/40 dark:text-yellow-400 dark:border-yellow-700/50 ring-2 ring-yellow-400/50';
          }

          return (
            <div key={idx} className={`flex items-center px-1.5 py-0.5 border rounded text-[10px] font-bold ${badgeColor}`} title={step.actual_approver_name || step.name}>
              {icon}{step.rank}
            </div>
          );
        })}
      </div>
    );
  };

  const canReserve = selectedDoc?.status === 'PENDING' && selectedDoc?.approval_line?.some((s: any, idx: number) => idx > selectedDoc.current_step_index && s.uid === appUser?.uid && !s.is_auto_approved);
  
  const currentStepUid = selectedDoc?.approval_line?.[selectedDoc.current_step_index]?.uid;
  const isMyTurn = currentStepUid === appUser?.uid;
  const isBranchManager = (appUser?.rank === '지점장' || RankWeight[appUser?.rank || '사원'] >= 50) && appUser?.branch === selectedDoc?.branch;
  const isHQAdmin = RankWeight[appUser?.rank || '사원'] >= 50 || appUser?.role === 'master';
  const hoursPending = selectedDoc?.pending_since ? (Date.now() - new Date(selectedDoc.pending_since).getTime()) / 3600000 : 0;
  const isTimeout = hoursPending >= 24;
  
  const canProcess = selectedDoc?.status === 'PENDING' && (isMyTurn || isBranchManager || isHQAdmin || isTimeout);

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage } = usePagination(filteredDocs, 20);

  return (
    <div className="flex-1 min-w-0 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm overflow-hidden flex flex-col h-fit">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-neutral-850 text-xs uppercase text-gray-500 font-bold border-b border-gray-150 dark:border-neutral-800">
            <tr>
              <th className="px-4 py-3 text-left">{t('app.colCategory') || "구분"}</th>
              <th className="px-4 py-3 text-left">{t('app.colTitle') || "제목"}</th>
              <th className="px-4 py-3 text-center">{t('app.colRequester') || "기안자"}</th>
              <th className="px-4 py-3 text-center">{t('app.colProgress') || "결재선 진행도"}</th>
              <th className="px-4 py-3 text-right">{t('app.colAmount') || "금액"}</th>
              <th className="px-4 py-3 text-center">{t('tbl.status') || "상태"}</th>
              <th className="px-4 py-3 text-center w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-medium">
            {loading ? (
              <tr><td colSpan={7} className="py-8 text-center text-gray-400">{t('app.loading') || "결재 문서를 불러오는 중..."}</td></tr>
            ) : paginatedData.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-gray-400">{t('app.noDocs') || "표시할 결재 문서가 없습니다."}</td></tr>
            ) : (
              paginatedData.map((item) => {
                const st = STATUS_CONF[item.status] || STATUS_CONF.PENDING;
                return (
                  <tr 
                    key={item.id} 
                    className="hover:bg-gray-50 dark:hover:bg-neutral-850/50 cursor-pointer transition-colors"
                    onClick={() => setSelectedDoc(item)}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {item.isDemo && (
                          <span className="px-1.5 py-0.5 bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold rounded text-[9px]">
                            DEMO
                          </span>
                        )}
                        <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-650 dark:text-indigo-400 rounded-md text-[10px] font-black">
                          {item.doc_type}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white truncate max-w-[150px]">{item.title}</td>
                    <td className="px-4 py-3 text-center text-gray-500 text-xs">{item.requester_name}</td>
                    <td className="px-4 py-3 text-center">
                      {item.approval_line?.length > 0 
                        ? renderApprovalLineBadges(item.approval_line, item.current_step_index)
                        : <span className="text-xs text-gray-500">{item.approver_name}</span>}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-600 dark:text-gray-300 font-mono text-xs">
                      {item.amount ? formatCurrency(item.amount) : '-'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.color}`}>
                        {st.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <ChevronRight className="w-4 h-4 text-gray-400 mx-auto" />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {filteredDocs.length > 0 && (
        <div className="mt-4 shrink-0 border-t border-neutral-200 dark:border-neutral-800 pt-4">
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalCount={totalCount}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* 결재 상세 정보 팝업 모달 (React Portal로 document.body에 마운트하여 상위 overflow/transform 트랩 탈출) */}
      {mounted && selectedDoc && createPortal(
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
                onClick={() => { setSelectedDoc(null); setComment(''); }} 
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

              {/* 직인/도장 전자결재란 (WorkflowApprovalStampBox) */}
              <div className="pt-2">
                <WorkflowApprovalStampBox
                  docId={selectedDoc.id}
                  docTitle={selectedDoc.title || selectedDoc.doc_type || '결재 문서'}
                  docStatus={selectedDoc.status}
                  steps={(selectedDoc.approval_line || [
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
                  }))}
                />
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('기안 상세 내용') || '기안 상세 내용'}</label>
                <div className="p-3 bg-gray-50 dark:bg-neutral-950 rounded-xl text-xs text-gray-700 dark:text-neutral-300 leading-relaxed border border-gray-150 dark:border-neutral-800 whitespace-pre-wrap min-h-24">
                  {selectedDoc.content || t('기재된 상세 내용이 없습니다.')}
                </div>
              </div>

              {/* 결재 진행 댓글 내역 */}
              {selectedDoc.comments && selectedDoc.comments.length > 0 && (
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold block">{t('결재 처리 이력') || '결재 처리 이력'}</label>
                  <div className="space-y-1.5">
                    {selectedDoc.comments.map((c: any, idx: number) => (
                      <div key={idx} className="p-2.5 bg-neutral-50 dark:bg-neutral-850 rounded-lg text-xs leading-relaxed border border-neutral-200/50 dark:border-neutral-800">
                        <div className="flex justify-between font-bold text-gray-500 mb-0.5">
                          <span>{c.author} ({c.action === 'APPROVED' ? '🟢 ' + t('승인') : '🔴 ' + t('반려')})</span>
                          <span className="text-[10px] font-normal font-mono">{typeof c.time === 'string' ? c.time.slice(0, 16).replace('T', ' ') : (c.time && typeof c.time.toDate === 'function' ? c.time.toDate().toISOString().slice(0, 16).replace('T', ' ') : String(c.time))}</span>
                        </div>
                        <p className="text-gray-800 dark:text-neutral-200 font-semibold">{c.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 결재 예약 액션 (내 차례가 아닐 때) */}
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

              {/* 내 차례가 아닐 때 안내 문구 */}
              {selectedDoc.status === 'PENDING' && !canProcess && !canReserve && (
                <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-bold text-center">
                  ⏳ 현재 결재 대기 순번이 아닙니다 (현재 결재 담당자: {selectedDoc.approval_line?.[selectedDoc.current_step_index]?.name || selectedDoc.approver_name || '다음 승인권자'}).
                </div>
              )}
            </div>

            {/* 하단 결재/반려 액션 버튼 */}
            {canProcess && (
              <div className="p-4 bg-gray-50/80 dark:bg-neutral-950/80 border-t dark:border-neutral-850 shrink-0 space-y-3">
                <input 
                  type="text" 
                  placeholder={t('결재/반려 의견 (반려 시 필수 입력)...') || '결재/반려 의견 (반려 시 필수 입력)...'} 
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  disabled={processing}
                  className="w-full text-xs p-2.5 border border-gray-200 dark:border-neutral-750 rounded-xl bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                />
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleAction('REJECTED')}
                    disabled={processing}
                    className="flex-1 py-2.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 font-extrabold rounded-xl text-xs transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {processing ? '처리 중...' : (t('app.btnReject') || '반려')}
                  </button>
                  <button 
                    onClick={() => handleAction('APPROVED')}
                    disabled={processing}
                    className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs shadow-md transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> {processing ? '처리 중...' : (t('app.btnApprove') || '결재 승인')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
