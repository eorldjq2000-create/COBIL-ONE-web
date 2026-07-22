"use client";

import React from "react"
import { useLanguage } from "@/contexts/LanguageContext";

interface AuditLogEntry {
  id: string
  action: string
  user: string
  timestamp: string
  details?: string
}

interface AuditLogWidgetProps {
  title?: string
  logs: AuditLogEntry[]
}

export default function AuditLogWidget({ title = "변경 이력 (Audit Log)", logs }: AuditLogWidgetProps) {
    const { t } = useLanguage();
  return (
    <div className="w-full flex flex-col p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm transition-opacity duration-300 hover:opacity-95">
      <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-4">{title}</h3>
      
      {/* 
        CRITICAL: overscroll-contain 적용하여 스크롤 락 방어 
      */}
      <div className="relative pl-3 border-l-2 border-neutral-100 dark:border-neutral-800 flex flex-col gap-5 max-h-[300px] overflow-y-auto overscroll-contain custom-scrollbar pr-1 py-1">
        {logs.length === 0 ? (
          <div className="text-sm text-neutral-500 py-4 text-center">{t('기록이 없습니다.')}</div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="relative flex flex-col gap-1 group">
              {/* Timeline dot */}
              <div className="absolute -left-[19px] top-1.5 w-3 h-3 rounded-full bg-white dark:bg-neutral-900 border-2 border-neutral-300 dark:border-neutral-600 group-hover:border-blue-500 transition-colors" />
              
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-neutral-900 dark:text-neutral-200">{log.action}</span>
                <span className="text-[10px] text-neutral-500 whitespace-nowrap">{log.timestamp}</span>
              </div>
              
              <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">{log.user}</span>
                {log.details && (
                  <>
                    <span className="w-1 h-1 rounded-full bg-neutral-300 dark:bg-neutral-700" />
                    <span className="truncate">{log.details}</span>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
