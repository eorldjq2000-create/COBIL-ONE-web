"use client";

import React, { useState, useEffect } from 'react';
import { ChevronRight, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from '@/contexts/LanguageContext';
import ApprovalLineBadges from './components/ApprovalLineBadges';
import ApprovalDetailModal from './components/ApprovalDetailModal';

import { ApprovalPolicyConfig } from '@/types/approvalPolicy';

interface ApprovalDocTableProps {
  filteredDocs: any[];
  loading: boolean;
  selectedDoc: any | null;
  setSelectedDoc: (doc: any | null) => void;
  comment: string;
  setComment: (val: string) => void;
  onProcess: (id: string, action: "APPROVED" | "REJECTED", signatureDataUrl?: string) => Promise<void>;
  onReserve: (id: string) => Promise<void>;
  appUser: any;
  policy?: ApprovalPolicyConfig;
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
  appUser,
  policy
}: ApprovalDocTableProps) {
  const { t, formatCurrency } = useLanguage();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const STATUS_CONF: Record<string, { label: string; color: string; icon: any }> = {
    PENDING:  { label: t('app.stPending') || '결재중',   color: 'bg-yellow-150 text-yellow-750 dark:bg-yellow-950/30 dark:text-yellow-450', icon: Clock },
    APPROVED: { label: t('app.stApproved') || '승인완료', color: 'bg-green-150 text-green-750 dark:bg-green-950/30 dark:text-green-450',  icon: CheckCircle2 },
    REJECTED: { label: t('app.stRejected') || '반려',    color: 'bg-red-150 text-red-650 dark:bg-red-950/30 dark:text-red-450',      icon: XCircle },
  };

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
                        ? <ApprovalLineBadges line={item.approval_line} currentIndex={item.current_step_index} />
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

      {mounted && selectedDoc && (
        <ApprovalDetailModal
          selectedDoc={selectedDoc}
          onClose={() => { setSelectedDoc(null); setComment(''); }}
          comment={comment}
          setComment={setComment}
          onProcess={onProcess}
          onReserve={onReserve}
          appUser={appUser}
          policy={policy}
        />
      )}
    </div>
  );
}
