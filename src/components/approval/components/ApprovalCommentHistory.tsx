"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface ApprovalCommentHistoryProps {
  comments: any[];
}

export default function ApprovalCommentHistory({ comments }: ApprovalCommentHistoryProps) {
  const { t } = useLanguage();

  if (!comments || comments.length === 0) return null;

  return (
    <div className="space-y-2">
      <label className="text-xs text-gray-400 font-bold block">
        {t('결재 처리 이력') || '결재 처리 이력'}
      </label>
      <div className="space-y-1.5">
        {comments.map((c: any, idx: number) => (
          <div key={idx} className="p-2.5 bg-neutral-50 dark:bg-neutral-850 rounded-lg text-xs leading-relaxed border border-neutral-200/50 dark:border-neutral-800">
            <div className="flex justify-between font-bold text-gray-500 mb-0.5">
              <span>{c.author} ({c.action === 'APPROVED' ? '🟢 ' + t('승인') : '🔴 ' + t('반려')})</span>
              <span className="text-[10px] font-normal font-mono">
                {typeof c.time === 'string' 
                  ? c.time.slice(0, 16).replace('T', ' ') 
                  : (c.time && typeof c.time.toDate === 'function' 
                      ? c.time.toDate().toISOString().slice(0, 16).replace('T', ' ') 
                      : String(c.time))}
              </span>
            </div>
            <p className="text-gray-800 dark:text-neutral-200 font-semibold">{c.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
