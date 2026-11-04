'use client';

import React from 'react';
import { formatKstDateTime } from '@/lib/kst';
import { ExternalLink, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';

export interface RestoreDrillItem {
  id: string;
  quarter: string;
  performed_at: string | null;
  performed_by: string;
  scope: string;
  target_project: string;
  duration_min: number;
  result: 'OK' | 'PARTIAL' | 'FAIL' | string;
  notes: string;
  evidence_url?: string | null;
}

interface DrillHistoryTableProps {
  drills: RestoreDrillItem[];
}

export function DrillHistoryTable({ drills }: DrillHistoryTableProps) {
  if (drills.length === 0) {
    return (
      <div className="text-center py-12 text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-xs">
        기록된 복구 연습 이력이 없습니다.
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="px-4 py-3 font-medium">분기</th>
              <th className="px-4 py-3 font-medium">수행 일시(KST)</th>
              <th className="px-4 py-3 font-medium">결과</th>
              <th className="px-4 py-3 font-medium">수행자</th>
              <th className="px-4 py-3 font-medium">시험 프로젝트</th>
              <th className="px-4 py-3 font-medium">소요 시간</th>
              <th className="px-4 py-3 font-medium">점검 특이사항</th>
              <th className="px-4 py-3 font-medium text-right">증빙</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {drills.map((drill) => (
              <tr key={drill.id} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-800/30">
                <td className="px-4 py-3 font-mono font-bold text-neutral-900 dark:text-white">
                  {drill.quarter}
                </td>
                <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                  {drill.performed_at ? formatKstDateTime(drill.performed_at) : '-'}
                </td>
                <td className="px-4 py-3">
                  {drill.result === 'OK' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" /> 정상
                    </span>
                  ) : drill.result === 'PARTIAL' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400">
                      <AlertTriangle className="w-3 h-3" /> 부분 성공
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-400">
                      <AlertTriangle className="w-3 h-3" /> 실패
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300 font-medium">
                  {drill.performed_by}
                </td>
                <td className="px-4 py-3 font-mono text-neutral-600 dark:text-neutral-400">
                  {drill.target_project}
                </td>
                <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400">
                  {drill.duration_min}분
                </td>
                <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300 max-w-xs truncate" title={drill.notes}>
                  {drill.notes}
                </td>
                <td className="px-4 py-3 text-right">
                  {drill.evidence_url ? (
                    <a
                      href={drill.evidence_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 font-medium"
                    >
                      보기 <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-neutral-400">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
