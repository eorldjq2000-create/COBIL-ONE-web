"use client";

import React from "react"
import { Calendar, User, CheckCircle2, AlertCircle, Clock, Link as LinkIcon, FileText, MessageSquare, Activity, ChevronRight } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

// 1. Header Widget (Premium Glassmorphism)
export function HeaderWidget({ title, status, assignee, date }: { title: string, status: string, assignee: string, date: string }) {
  const isGood = status === "정상" || status.includes("완료")
  const isWarning = status.includes("부족") || status.includes("대기")

  return (
    <div className="relative overflow-hidden bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl border border-white/50 dark:border-white/10 rounded-3xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-[0_8px_30px_rgb(0,0,0,0.2)] transition-all group hover:bg-white/90 dark:hover:bg-neutral-900/90">
      <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-blue-500/10 to-purple-500/10 rounded-full blur-3xl -z-10 transition-transform group-hover:scale-150 duration-700" />
      
      <div className="flex flex-col gap-2 z-10">
        <h2 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white flex items-center gap-2">
          {title}
        </h2>
        <div className="flex items-center gap-4 text-sm font-medium text-neutral-500 dark:text-neutral-400">
          <span className="flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-800/50 px-2.5 py-1 rounded-lg">
            <User className="w-3.5 h-3.5" />
            {assignee}
          </span>
          <span className="flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-800/50 px-2.5 py-1 rounded-lg">
            <Calendar className="w-3.5 h-3.5" />
            {date}
          </span>
        </div>
      </div>
      
      <div className={`mt-4 md:mt-0 z-10 flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-bold shadow-sm backdrop-blur-md border
        ${isGood ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' : 
          isWarning ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20' : 
          'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'}
      `}>
        {isGood ? <CheckCircle2 className="w-4 h-4" /> : isWarning ? <AlertCircle className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
        {status}
      </div>
    </div>
  )
}

// 2. Progress Widget (Glowing & Animated)
export function ProgressWidget({ progress }: { progress: number }) {
    const { t } = useLanguage();
  return (
    <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl border border-white/40 dark:border-white/5 rounded-3xl p-6 flex flex-col gap-4 shadow-lg shadow-neutral-200/20 dark:shadow-none">
      <div className="flex justify-between items-end">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-blue-500/10 rounded-xl">
            <Activity className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <span className="text-base font-bold text-neutral-800 dark:text-neutral-200 tracking-tight">{t('전체 진행 상황')}</span>
        </div>
        <span className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400">
          {progress}%
        </span>
      </div>
      <div className="relative w-full bg-neutral-200/50 dark:bg-neutral-800/50 h-3 rounded-full overflow-hidden backdrop-blur-sm">
        <div 
          className="absolute top-0 left-0 h-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 rounded-full transition-all duration-1000 ease-out shadow-[0_0_15px_rgba(99,102,241,0.6)]" 
          style={{ width: `${progress}%` }} 
        >
          {/* Shimmer effect inside progress bar */}
          <div className="absolute inset-0 bg-white/20 w-full h-full animate-[shimmer_2s_infinite] -skew-x-12" style={{ backgroundImage: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)' }} />
        </div>
      </div>
    </div>
  )
}

// 3. Relation Widget (Premium Lists)
export function RelationWidget({ 
  items, 
  onItemClick 
}: { 
  items: { id: string, name: string, detail: string }[];
  onItemClick?: (item: { id: string, name: string, detail: string }) => void;
}) {
    const { t } = useLanguage();
  return (
    <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl border border-white/50 dark:border-white/10 rounded-3xl p-6 shadow-sm flex flex-col min-h-0 flex-1 group hover:shadow-md transition-shadow">
      <div className="flex items-center gap-2 mb-4">
        <LinkIcon className="w-5 h-5 text-indigo-500" />
        <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-100 tracking-tight">{t('연관 데이터')}</h3>
      </div>
      <div className="overflow-y-auto max-h-[25dvh] overscroll-contain pr-2 space-y-3 custom-scrollbar">
        {items.map(item => {
          const isPdf = item.name.toLowerCase().includes('.pdf');
          const isComment = item.name.includes('코멘트');
          return (
            <div 
              key={item.id} 
              onClick={() => onItemClick?.(item)}
              className={`group/item flex items-center gap-4 p-3.5 bg-white dark:bg-neutral-800/50 rounded-2xl border border-neutral-100 dark:border-neutral-700/50 transition-all duration-300 ${
                onItemClick ? "hover:border-indigo-200 dark:hover:border-indigo-500/30 hover:shadow-sm cursor-pointer hover:-translate-y-0.5" : ""
              }`}
            >
              <div className={`p-2.5 rounded-xl flex-shrink-0 transition-colors ${isPdf ? 'bg-red-50 text-red-500 dark:bg-red-500/10 dark:text-red-400' : isComment ? 'bg-amber-50 text-amber-500 dark:bg-amber-500/10 dark:text-amber-400' : 'bg-blue-50 text-blue-500 dark:bg-blue-500/10 dark:text-blue-400'}`}>
                {isPdf ? <FileText className="w-4 h-4" /> : isComment ? <MessageSquare className="w-4 h-4" /> : <LinkIcon className="w-4 h-4" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sm text-neutral-900 dark:text-white truncate">{item.name}</div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">{item.detail}</div>
              </div>
              {onItemClick && (
                <ChevronRight className="w-4 h-4 text-neutral-300 dark:text-neutral-600 group-hover/item:text-indigo-500 transition-colors transform group-hover/item:translate-x-1" />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// 4. Audit Log Widget (Glowing Timeline)
export function AuditLogWidget({ logs }: { logs: { id: string, timestamp: string, user: string, action: string }[] }) {
    const { t } = useLanguage();
  return (
    <div className="bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl border border-white/50 dark:border-white/10 rounded-3xl p-6 shadow-sm flex flex-col min-h-0 flex-1">
      <div className="flex items-center gap-2 mb-5">
        <Clock className="w-5 h-5 text-emerald-500" />
        <h3 className="text-lg font-bold text-neutral-800 dark:text-neutral-100 tracking-tight">{t('변경 이력')}</h3>
      </div>
      <div className="overflow-y-auto max-h-[25dvh] overscroll-contain pr-4 space-y-4 relative before:absolute before:inset-0 before:ml-[11px] before:-translate-x-px before:h-full before:w-[2px] before:bg-gradient-to-b before:from-neutral-200 before:via-neutral-200 before:to-transparent dark:before:from-neutral-700 dark:before:via-neutral-700 custom-scrollbar">
        {logs.map((log, index) => (
          <div key={log.id} className="relative flex items-start gap-4 group">
            {/* Timeline dot with glowing effect */}
            <div className="relative z-10 flex-shrink-0 mt-1">
              <div className={`w-6 h-6 rounded-full border-4 border-white dark:border-neutral-900 flex items-center justify-center transition-transform duration-300 group-hover:scale-110
                ${index === 0 ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'bg-neutral-300 dark:bg-neutral-600'}
              `} />
            </div>
            
            <div className="flex-1 bg-white/50 dark:bg-neutral-800/40 p-4 rounded-2xl border border-neutral-100 dark:border-neutral-700/50 hover:bg-white dark:hover:bg-neutral-800 transition-colors shadow-sm">
              <div className="flex justify-between items-center mb-1">
                <span className="font-bold text-sm text-neutral-900 dark:text-white flex items-center gap-1.5">
                  <div className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-[10px] text-indigo-700 dark:text-indigo-300 font-black">
                    {log.user.charAt(0)}
                  </div>
                  {log.user}
                </span>
                <span className="text-[11px] font-medium text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">{log.timestamp}</span>
              </div>
              <div className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">{log.action}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
