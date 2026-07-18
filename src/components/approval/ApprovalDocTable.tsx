"use client";

import React, { useState } from 'react';
import { ChevronRight, Clock, CheckCircle2, XCircle, FileText, Send, X } from 'lucide-react';

interface ApprovalDocTableProps {
  filteredDocs: any[];
  loading: boolean;
  selectedDoc: any | null;
  setSelectedDoc: (doc: any | null) => void;
  comment: string;
  setComment: (val: string) => void;
  onProcess: (id: string, action: "APPROVED" | "REJECTED") => Promise<void>;
  appUser: any;
}

const STATUS_CONF: Record<string, { label: string; color: string; icon: any }> = {
  PENDING:  { label: '결재중',   color: 'bg-yellow-150 text-yellow-750 dark:bg-yellow-950/30 dark:text-yellow-450', icon: Clock },
  APPROVED: { label: '승인완료', color: 'bg-green-150 text-green-750 dark:bg-green-950/30 dark:text-green-450',  icon: CheckCircle2 },
  REJECTED: { label: '반려',    color: 'bg-red-150 text-red-650 dark:bg-red-950/30 dark:text-red-450',      icon: XCircle },
};

export default function ApprovalDocTable({
  filteredDocs,
  loading,
  selectedDoc,
  setSelectedDoc,
  comment,
  setComment,
  onProcess,
  appUser
}: ApprovalDocTableProps) {
  const [processing, setProcessing] = useState(false);

  const handleAction = async (action: "APPROVED" | "REJECTED") => {
    if (!selectedDoc) return;
    setProcessing(true);
    try {
      await onProcess(selectedDoc.id, action);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="flex-1 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm overflow-hidden flex flex-col h-fit">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-neutral-850 text-xs uppercase text-gray-500 font-bold border-b border-gray-150 dark:border-neutral-800">
            <tr>
              <th className="px-4 py-3 text-left">구분</th>
              <th className="px-4 py-3 text-left">제목</th>
              <th className="px-4 py-3 text-center">기안자</th>
              <th className="px-4 py-3 text-center">결재자</th>
              <th className="px-4 py-3 text-right">금액</th>
              <th className="px-4 py-3 text-center">상태</th>
              <th className="px-4 py-3 text-center w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-medium">
            {loading ? (
              <tr><td colSpan={7} className="py-8 text-center text-gray-400">결재 문서를 불러오는 중...</td></tr>
            ) : filteredDocs.length === 0 ? (
              <tr><td colSpan={7} className="py-8 text-center text-gray-400">표시할 결재 문서가 없습니다.</td></tr>
            ) : (
              filteredDocs.map((item) => {
                const st = STATUS_CONF[item.status] || STATUS_CONF.PENDING;
                return (
                  <tr 
                    key={item.id} 
                    className="hover:bg-gray-50 dark:hover:bg-neutral-850/50 cursor-pointer transition-colors"
                    onClick={() => setSelectedDoc(item)}
                  >
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-650 dark:text-indigo-400 rounded-md text-[10px] font-black">
                        {item.doc_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white truncate max-w-[150px]">{item.title}</td>
                    <td className="px-4 py-3 text-center text-gray-500 text-xs">{item.requester_name}</td>
                    <td className="px-4 py-3 text-center text-gray-500 text-xs">{item.approver_name}</td>
                    <td className="px-4 py-3 text-right text-gray-600 dark:text-gray-300 font-mono text-xs">
                      {item.amount ? `${item.amount.toLocaleString()}원` : '-'}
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

      {/* 결재 상세 정보 팝업 모달 */}
      {selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-605 dark:text-indigo-400 rounded-md text-[10px] font-black">
                  {selectedDoc.doc_type}
                </span>
                <h3 className="font-extrabold text-base text-gray-900 dark:text-white truncate max-w-[200px]">
                  {selectedDoc.title}
                </h3>
              </div>
              <button 
                onClick={() => { setSelectedDoc(null); setComment(''); }} 
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-2 gap-3 text-xs bg-gray-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-gray-150 dark:border-neutral-800 font-bold">
                <div className="flex justify-between"><span className="text-gray-400">기안자:</span> <span className="text-gray-800 dark:text-white">{selectedDoc.requester_name}</span></div>
                <div className="flex justify-between"><span className="text-gray-400">결재자:</span> <span className="text-gray-800 dark:text-white">{selectedDoc.approver_name}</span></div>
                {selectedDoc.amount && (
                  <div className="col-span-2 flex justify-between border-t border-gray-200/50 dark:border-neutral-800 pt-2 mt-2">
                    <span className="text-gray-400">청구 금액:</span> 
                    <span className="font-mono text-sm text-indigo-600 dark:text-indigo-400">{selectedDoc.amount.toLocaleString()}원</span>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">기안 상세 내용</label>
                <div className="p-3 bg-gray-50 dark:bg-neutral-950 rounded-xl text-xs text-gray-700 dark:text-neutral-300 leading-relaxed border border-gray-150 dark:border-neutral-800 whitespace-pre-wrap min-h-24">
                  {selectedDoc.content || "기재된 상세 내용이 없습니다."}
                </div>
              </div>

              {/* 결재 진행 댓글 내역 */}
              {selectedDoc.comments && selectedDoc.comments.length > 0 && (
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold block">결재 처리 이력</label>
                  <div className="space-y-1.5">
                    {selectedDoc.comments.map((c: any, idx: number) => (
                      <div key={idx} className="p-2.5 bg-neutral-50 dark:bg-neutral-850 rounded-lg text-xs leading-relaxed border border-neutral-200/50 dark:border-neutral-800">
                        <div className="flex justify-between font-bold text-gray-500 mb-0.5">
                          <span>{c.author} ({c.action === 'APPROVED' ? '🟢 승인' : '🔴 반려'})</span>
                          <span className="text-[10px] font-normal font-mono">{c.time.slice(0, 16).replace('T', ' ')}</span>
                        </div>
                        <p className="text-gray-800 dark:text-neutral-200 font-semibold">{c.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 결재 권한자가 결재 중 상태일 때만 처리 인터페이스 노출 */}
              {selectedDoc.status === 'PENDING' && selectedDoc.requester_uid !== appUser?.uid && (
                <div className="border-t dark:border-neutral-800 pt-4 space-y-3">
                  <div>
                    <label className="text-xs text-gray-400 font-bold block mb-1">의견 기재 (반려 시 필수)</label>
                    <input 
                      type="text" 
                      value={comment}
                      onChange={e => setComment(e.target.value)}
                      placeholder="의견을 입력하세요 (예: 영수증 누락으로 반려합니다)"
                      className="w-full px-3 py-2 text-xs border border-gray-300 dark:border-neutral-700 rounded-lg bg-transparent text-gray-800 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => handleAction('REJECTED')}
                      disabled={processing}
                      className="flex-1 py-2.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/20 dark:hover:bg-red-950/40 text-red-650 font-bold rounded-xl text-xs transition disabled:opacity-50"
                    >
                      🔴 반려 처리
                    </button>
                    <button 
                      onClick={() => handleAction('APPROVED')}
                      disabled={processing}
                      className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition shadow-md shadow-indigo-500/20 disabled:opacity-50"
                    >
                      🟢 승인 처리
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
