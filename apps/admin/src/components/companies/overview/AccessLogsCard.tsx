"use client";

import React from 'react';
import { UserCheck, Shield } from 'lucide-react';
import { AccessLogItem } from './overviewTypes';
import { formatDateSafe } from './overviewUtils';

interface AccessLogsCardProps {
  data?: AccessLogItem[];
  error?: string;
}

export default function AccessLogsCard({ data, error }: AccessLogsCardProps) {
  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <UserCheck className="w-4 h-4" /> 최근 고객 접속
        </h4>
        <p className="mt-3 text-xs text-neutral-500">접속 로그를 불러오지 못했습니다.</p>
      </div>
    );
  }

  const logs = data || [];

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-cyan-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">최근 고객 접속</h4>
          </div>
          <span className="text-[11px] text-neutral-400 flex items-center gap-1">
            <Shield className="w-3 h-3 text-neutral-400" /> 마스킹 보호
          </span>
        </div>

        <div className="mt-3">
          {logs.length === 0 ? (
            <div className="text-xs text-neutral-400 py-6 text-center bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
              기록된 최근 접속 내역이 없습니다.
            </div>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg border border-neutral-100 dark:border-neutral-800 flex items-center justify-between"
                >
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-neutral-900 dark:text-white">
                        {log.name_masked || '사용자'}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                        {log.role}
                      </span>
                    </div>
                    <span className="text-[10px] text-neutral-400 mt-0.5">
                      최근 활동: {formatDateSafe(log.last_at)}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    {log.count}회
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
