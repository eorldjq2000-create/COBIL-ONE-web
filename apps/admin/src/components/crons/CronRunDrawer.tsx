'use client';

import React, { useEffect, useState } from 'react';
import { X, RefreshCw, CheckCircle2, AlertTriangle, Layers } from 'lucide-react';
import { formatKstDateTime } from '@/lib/kst';

export interface CronRunItem {
  id: string;
  name: string;
  started_at: string | null;
  ended_at: string | null;
  ms: number | null;
  ok: boolean;
  code: number | string | null;
  processed: number | null;
  meta: Record<string, any> | null;
}

interface CronRunDrawerProps {
  cronName: string | null;
  token: string | null;
  onClose: () => void;
}

export function CronRunDrawer({ cronName, token, onClose }: CronRunDrawerProps) {
  const [runs, setRuns] = useState<CronRunItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchRuns = async () => {
    if (!cronName) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/crons/${encodeURIComponent(cronName)}/runs?limit=50`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('실행 기록 조회 실패');
      const data = await res.json();
      setRuns(data.runs || []);
    } catch {
      setError('실행 기록을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (cronName) {
      fetchRuns();
    } else {
      setRuns([]);
    }
  }, [cronName]);

  if (!cronName) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-2xl bg-white dark:bg-neutral-900 h-full shadow-2xl flex flex-col border-l border-neutral-200 dark:border-neutral-800 animate-in slide-in-from-right duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
              {cronName} 최근 실행 기록
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchRuns}
              disabled={loading}
              className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
              title="새로고침"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
              title="닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-4 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 text-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20 text-neutral-400 text-sm">
              <RefreshCw className="w-5 h-5 animate-spin mr-2" /> 실행 기록을 조회 중입니다...
            </div>
          ) : runs.length === 0 ? (
            <div className="text-center py-20 text-neutral-400 text-sm">
              기록된 실행 이력이 없습니다.
            </div>
          ) : (
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 border-b border-neutral-200 dark:border-neutral-800">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">시작 시각(KST)</th>
                    <th className="px-4 py-2.5 font-medium">결과</th>
                    <th className="px-4 py-2.5 font-medium">소요(ms)</th>
                    <th className="px-4 py-2.5 font-medium">처리 건수</th>
                    <th className="px-4 py-2.5 font-medium">응답 코드</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {runs.map((run) => (
                    <tr key={run.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/40">
                      <td className="px-4 py-3 text-neutral-700 dark:text-neutral-300 whitespace-nowrap font-mono text-xs">
                        {run.started_at ? formatKstDateTime(run.started_at) : '-'}
                      </td>
                      <td className="px-4 py-3">
                        {run.ok ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium text-xs">
                            <CheckCircle2 className="w-3.5 h-3.5" /> 성공
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium text-xs">
                            <AlertTriangle className="w-3.5 h-3.5" /> 실패
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 text-xs">
                        {typeof run.ms === 'number' ? `${run.ms}ms` : '-'}
                      </td>
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 text-xs">
                        {typeof run.processed === 'number' ? `${run.processed}건` : '-'}
                      </td>
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400 text-xs font-mono">
                        {run.code ?? '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
