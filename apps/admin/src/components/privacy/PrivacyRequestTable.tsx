'use client';

import React from 'react';
import { PrivacyRequest } from '@/lib/privacy';
import { getRemainingDaysKST } from '@/lib/privacy/deadline';

interface Props {
  requests: PrivacyRequest[];
  onSelectRequest: (req: PrivacyRequest) => void;
  onIssueCertificate: (req: PrivacyRequest) => void;
}

const TYPE_LABELS: Record<string, string> = {
  ACCESS: '열람',
  CORRECTION: '정정',
  DELETION: '삭제·파기',
  SUSPENSION: '처리정지',
  WITHDRAW_CONSENT: '동의철회',
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  RECEIVED: { label: '접수', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' },
  FORWARDED: { label: '고객사 전달', color: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300' },
  IN_PROGRESS: { label: '처리중', color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  DONE: { label: '완료', color: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' },
  REJECTED: { label: '반려', color: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' },
};

function renderDueBadge(due_at: string, status: string) {
  if (status === 'DONE' || status === 'REJECTED') {
    return <span className="text-xs text-neutral-400">종결</span>;
  }
  const remaining = getRemainingDaysKST(due_at);
  if (remaining < 0) {
    return <span className="px-2 py-0.5 text-xs font-bold rounded bg-red-600 text-white animate-pulse">초과 ({Math.abs(remaining)}일 지연)</span>;
  }
  if (remaining <= 1) {
    return <span className="px-2 py-0.5 text-xs font-bold rounded bg-red-500 text-white">D-{remaining} 긴급</span>;
  }
  if (remaining <= 3) {
    return <span className="px-2 py-0.5 text-xs font-bold rounded bg-amber-500 text-white">D-{remaining} 경고</span>;
  }
  return <span className="px-2 py-0.5 text-xs rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">D-{remaining}</span>;
}

export default function PrivacyRequestTable({ requests, onSelectRequest, onIssueCertificate }: Props) {
  if (requests.length === 0) {
    return (
      <div className="p-12 text-center text-neutral-500 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800">
        접수된 개인정보 요구 내역이 없습니다.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-xs font-semibold uppercase text-neutral-500">
          <tr>
            <th className="px-4 py-3">요구 ID</th>
            <th className="px-4 py-3">고객사 코드</th>
            <th className="px-4 py-3">유형</th>
            <th className="px-4 py-3">정보주체 식별</th>
            <th className="px-4 py-3">접수일시 (KST)</th>
            <th className="px-4 py-3">처리 기한</th>
            <th className="px-4 py-3">상태</th>
            <th className="px-4 py-3 text-right">관리</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {requests.map((r) => {
            const statusMeta = STATUS_LABELS[r.status] || { label: r.status, color: 'bg-neutral-100 text-neutral-700' };
            const isOverdue = (r.status !== 'DONE' && r.status !== 'REJECTED') && getRemainingDaysKST(r.due_at) <= 1;
            return (
              <tr key={r.id} className={`hover:bg-neutral-50/60 dark:hover:bg-neutral-800/40 transition-colors ${isOverdue ? 'bg-red-50/40 dark:bg-red-950/20' : ''}`}>
                <td className="px-4 py-3 font-mono text-xs font-medium text-neutral-900 dark:text-white">{r.id.slice(0, 8)}</td>
                <td className="px-4 py-3 font-mono text-xs">{r.company_code}</td>
                <td className="px-4 py-3 font-medium">{TYPE_LABELS[r.type] || r.type}</td>
                <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 font-mono text-xs">{r.subject_ref}</td>
                <td className="px-4 py-3 text-xs text-neutral-500">
                  {new Date(r.received_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    {renderDueBadge(r.due_at, r.status)}
                    <span className="text-xs text-neutral-400">
                      ({new Date(r.due_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' })})
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusMeta.color}`}>{statusMeta.label}</span>
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    onClick={() => onSelectRequest(r)}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
                  >
                    상세 / 이력
                  </button>
                  {r.type === 'DELETION' && r.status === 'DONE' && (
                    <button
                      onClick={() => onIssueCertificate(r)}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-90 transition"
                    >
                      파기 확인서
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
