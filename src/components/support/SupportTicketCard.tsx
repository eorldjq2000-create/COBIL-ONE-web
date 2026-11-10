'use client';

import React from 'react';
import { HeadphonesIcon, Clock, CheckCircle, ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface SupportTicketCardProps {
  ticket: {
    id: string;
    title: string;
    content: string;
    status: string;
    reply?: string | null;
    created_at?: any;
  };
  isExpanded: boolean;
  onToggleExpand: () => void;
  onDelete: (e: React.MouseEvent) => void;
}

export default function SupportTicketCard({
  ticket,
  isExpanded,
  onToggleExpand,
  onDelete,
}: SupportTicketCardProps) {
  const { t } = useLanguage();

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '';
    const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) + ' ' + d.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm transition-all">
      {/* Header (Clickable for accordion) */}
      <div 
        onClick={onToggleExpand}
        className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex items-center justify-between cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          {ticket.status?.toLowerCase() === 'open' ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400">
              <Clock className="w-3 h-3" /> {t('대기중')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
              <CheckCircle className="w-3 h-3" /> {t('답변완료')}
            </span>
          )}
          <h2 className="text-base font-bold text-neutral-900 dark:text-white">{ticket.title || (ticket as any).subject}</h2>
        </div>
        
        <div className="flex items-center gap-4">
          <span className="text-xs text-neutral-500">{formatDate(ticket.created_at)}</span>
          <div className="flex items-center gap-2">
            <button
              onClick={onDelete}
              className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
              title={t('삭제하기')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
            {isExpanded ? (
              <ChevronUp className="w-5 h-5 text-neutral-400" />
            ) : (
              <ChevronDown className="w-5 h-5 text-neutral-400" />
            )}
          </div>
        </div>
      </div>
      
      {/* Expandable Content */}
      {isExpanded && (
        <div className="animate-in slide-in-from-top-2 duration-200">
          <div className="p-5 text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap text-sm leading-relaxed">
            {ticket.content}
          </div>
          
          {ticket.status === 'closed' && ticket.reply && (
            <div className="border-t border-blue-100 dark:border-blue-900/30 bg-blue-50 dark:bg-blue-900/10 p-5">
              <div className="flex items-center gap-2 mb-2 text-blue-700 dark:text-blue-400 font-bold text-sm">
                <HeadphonesIcon className="w-4 h-4" />
                {t('운영자 답변')}
              </div>
              <div className="text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap text-sm leading-relaxed">
                {ticket.reply}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
