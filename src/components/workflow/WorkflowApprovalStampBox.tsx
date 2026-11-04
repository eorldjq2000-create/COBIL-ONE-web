'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export interface ApprovalStepItem {
  role_title: string; // e.g. '기안', '검토', '승인'
  approver_name: string; // e.g. '홍길동', '이대표'
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SKIPPED' | 'RESERVED';
  skip_reason?: string;
  approved_at?: string;
  stamp_url?: string;
}

interface WorkflowApprovalStampBoxProps {
  docId: string;
  docTitle: string;
  steps: ApprovalStepItem[];
  docStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'IN_PROGRESS' | string;
  wormHash?: string;
}

export default function WorkflowApprovalStampBox({
  docId,
  docTitle,
  steps,
  docStatus = 'APPROVED',
  wormHash,
}: WorkflowApprovalStampBoxProps) {
  const { t } = useLanguage();
  const isCompleted = docStatus === 'APPROVED' || docStatus === 'COMPLETED';
  const isRejected = docStatus === 'REJECTED';

  // 이전 steps 의 status 목록을 추적하여 "새로 승인된" step만 애니메이션을 부여합니다.
  const prevStatusesRef = React.useRef<string[]>([]);
  const newlyApprovedIndicesRef = React.useRef<Set<number>>(new Set());

  React.useEffect(() => {
    const prev = prevStatusesRef.current;
    if (prev.length > 0) {
      steps.forEach((step, idx) => {
        const prevStatus = prev[idx];
        if (prevStatus && prevStatus !== 'APPROVED' && step.status === 'APPROVED') {
          newlyApprovedIndicesRef.current.add(idx);
        }
      });
    }
    prevStatusesRef.current = steps.map((s) => s.status);
  }, [steps]);

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl text-slate-100 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
        <div>
          <h4 className="text-sm font-bold text-slate-200">{docTitle}</h4>
          <span className="text-xs text-slate-400 font-mono">문서 ID: {docId}</span>
        </div>
        <div className="text-right">
          {isCompleted ? (
            <span className="inline-block px-2.5 py-1 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-400 text-xs font-semibold">
              전자결재 진행 완료
            </span>
          ) : isRejected ? (
            <span className="inline-block px-2.5 py-1 rounded-full bg-rose-950/60 border border-rose-500/40 text-rose-400 text-xs font-semibold">
              전자결재 반려됨
            </span>
          ) : (
            <span className="inline-block px-2.5 py-1 rounded-full bg-amber-950/60 border border-amber-500/40 text-amber-400 text-xs font-semibold">
              전자결재 진행 중
            </span>
          )}
        </div>
      </div>

      {/* Korean Standard 3-Tier Approval Box (결재란) */}
      <div className="overflow-x-auto mb-4">
        <table className="w-full max-w-xl ml-auto border-collapse border border-slate-700 text-center text-xs">
          <thead>
            <tr className="bg-slate-800/80 text-slate-300">
              <th className="w-12 border border-slate-700 py-1 font-semibold bg-slate-900">구분</th>
              {steps.map((step, idx) => (
                <th key={idx} className="border border-slate-700 py-1 font-semibold">
                  {step.role_title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Approver Name Row */}
            <tr className="bg-slate-900 text-slate-200">
              <td className="border border-slate-700 py-1 font-medium bg-slate-800/40">성명</td>
              {steps.map((step, idx) => (
                <td key={idx} className="border border-slate-700 py-1 font-bold">
                  {step.approver_name}
                </td>
              ))}
            </tr>

            {/* Stamp / Seal Image Stamping Row */}
            <tr className="h-20 bg-slate-950">
              <td className="border border-slate-700 py-1 font-medium bg-slate-800/40 text-slate-400">서명/인</td>
              {steps.map((step, idx) => {
                const isNewlyApproved = newlyApprovedIndicesRef.current.has(idx);
                const animClass = isNewlyApproved ? 'animate-stamp-slam' : '';

                return (
                  <td key={idx} className="border border-slate-700 p-1 relative align-middle">
                    {step.status === 'APPROVED' ? (
                      <div className={`flex flex-col items-center justify-center h-full ${animClass}`}>
                        {step.stamp_url ? (
                          <div className="w-14 h-14 relative flex items-center justify-center">
                            <img
                              src={step.stamp_url}
                              alt={t('전자 직인')}
                              className="max-w-full max-h-full object-contain filter drop-shadow-[0_0_2px_rgba(220,38,38,0.5)]"
                            />
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-full border-2 border-red-600 flex items-center justify-center text-[10px] font-bold text-red-500 font-serif rotate-[-12deg]">
                            {step.approver_name}인
                          </div>
                        )}
                        {step.approved_at && (
                          <span className="text-[9px] text-slate-400 font-mono mt-0.5">{step.approved_at}</span>
                        )}
                      </div>
                    ) : step.status === 'SKIPPED' ? (
                    <div className="flex flex-col items-center justify-center h-full">
                      <div className="w-12 h-12 rounded-full border-2 border-purple-500 flex items-center justify-center text-[9px] font-bold text-purple-400 font-serif rotate-[-6deg]">
                        대리/직권
                      </div>
                      <span className="text-[9px] text-purple-300 font-mono mt-0.5 font-bold truncate max-w-[80px]" title={step.skip_reason || '직권승인'}>
                        {step.skip_reason || '직권승인'}
                      </span>
                    </div>
                  ) : step.status === 'RESERVED' ? (
                    <div className="flex flex-col items-center justify-center h-full">
                      <div className="w-12 h-12 rounded-full border-2 border-blue-500 flex items-center justify-center text-[9px] font-bold text-blue-400 font-serif">
                        예약됨
                      </div>
                      <span className="text-[9px] text-blue-300 font-mono mt-0.5">자동승인대기</span>
                    </div>
                  ) : step.status === 'REJECTED' ? (
                    <div className="flex flex-col items-center justify-center h-full">
                      <div className="w-12 h-12 rounded-full border-2 border-rose-600 flex items-center justify-center text-[10px] font-bold text-rose-500 font-serif">
                        반려
                      </div>
                    </div>
                  ) : (
                    <span className="text-slate-600 text-xs italic">대기중</span>
                  )}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
      </div>

      {/* Content Hash Watermark */}
      {wormHash && wormHash.trim().length > 0 ? (
        <div className="bg-slate-950 rounded-xl p-2.5 border border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400 font-mono">
          <span className="flex items-center gap-1 text-slate-300">
            <span>🛡️ 결재 내용 해시:</span>
          </span>
          <span className="text-indigo-400 truncate max-w-xs">{wormHash}</span>
        </div>
      ) : null}
    </div>
  );
}
