'use client';

import { Calendar, Monitor, User, Hash } from "lucide-react";
import { formatKstDateTime } from "@/lib/kst";
import { ErrorLog } from "./errorLogTypes";

export function ErrorLogCard({ log }: { log: ErrorLog }) {
  const compCode = log['companyCode'] || log.company_code || 'anonymous';

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col gap-3">
      <div className="flex justify-between items-start gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 rounded text-xs font-bold">
              {log.count > 1 ? `발생 ${log.count}회` : '최초 발생'}
            </span>
            <span className="text-xs text-neutral-500 font-mono truncate">{log.errorHash}</span>
          </div>
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-white break-all">
            {log.message}
          </h3>
        </div>
        <div className="text-right shrink-0">
          <div className="text-xs text-neutral-500 flex items-center justify-end gap-1 mb-1">
            <Calendar className="w-3 h-3" />
            최근: {formatKstDateTime(log.lastSeenAt, 'locale') || '-'}
          </div>
          <div className="text-xs text-neutral-400">
            최초: {formatKstDateTime(log.createdAt, 'locale') || '-'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-neutral-50 dark:bg-neutral-950 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800">
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <Monitor className="w-4 h-4 text-neutral-400 shrink-0" />
            <span className="text-neutral-600 dark:text-neutral-300 truncate" title={log.userAgent}>{log.userAgent}</span>
          </div>
          <div className="flex gap-2">
            <span className="w-4 h-4 text-neutral-400 font-bold shrink-0">IP</span>
            <span className="text-neutral-600 dark:text-neutral-300">{log.ip}</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex gap-2 items-center">
            <User className="w-4 h-4 text-neutral-400 shrink-0" />
            <span className="text-neutral-600 dark:text-neutral-300">
              {compCode !== 'anonymous' ? `${compCode} / ` : ''}{log.userId}
            </span>
          </div>
          <div className="flex gap-2 items-center">
            <Hash className="w-4 h-4 text-neutral-400 shrink-0" />
            <a href={log.url} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline truncate">
              {log.url}
            </a>
          </div>
        </div>
      </div>

      {log.stack && (
        <details className="text-xs">
          <summary className="cursor-pointer text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 font-medium">
            스택 트레이스 (Stack Trace) 보기
          </summary>
          <pre className="mt-2 p-3 bg-neutral-900 text-neutral-300 rounded-xl overflow-x-auto whitespace-pre-wrap break-all">
            {log.stack}
          </pre>
        </details>
      )}
    </div>
  );
}
