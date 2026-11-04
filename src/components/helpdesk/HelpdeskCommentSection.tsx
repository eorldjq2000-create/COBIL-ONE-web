'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { HelpdeskComment } from '@/lib/helpdesk/types';
import { formatKstFull } from './formatters';

interface Props {
  comments: HelpdeskComment[];
  onAddComment: (content: string, isInternal: boolean) => Promise<void>;
  loading?: boolean;
}

export default function HelpdeskCommentSection({
  comments,
  onAddComment,
  loading = false,
}: Props) {
  const { t } = useLanguage();
  const [content, setContent] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAddComment(content.trim(), isInternal);
      setContent('');
      setIsInternal(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-6 border-t border-slate-200 pt-4">
      <h4 className="text-xs font-semibold text-slate-800 mb-3">
        {t('처리 및 대화 이력')} ({comments.length})
      </h4>

      <div className="space-y-3 mb-4 max-h-56 overflow-y-auto pr-1">
        {comments.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            {t('등록된 댓글이나 처리 메모가 없습니다.')}
          </p>
        ) : (
          comments.map((c) => (
            <div
              key={c.id}
              className={`p-2.5 rounded text-xs border ${
                c.is_internal
                  ? 'bg-amber-50/60 border-amber-200 text-amber-900'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <span>{c.author_name}</span>
                  {c.is_internal && (
                    <span className="px-1 py-0.2 bg-amber-200 text-amber-800 text-[10px] rounded font-semibold">
                      {t('내부 메모')}
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 font-mono">
                  {formatKstFull(c.created_at)}
                </span>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed">{c.content}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={t('답변 내용 또는 조치 내역을 입력하세요...')}
          rows={2}
          className="w-full text-xs border border-slate-300 rounded p-2 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
          disabled={loading || submitting}
        />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={isInternal}
              onChange={(e) => setIsInternal(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              disabled={loading || submitting}
            />
            <span>{t('사내 담당자 전용 메모 (요청자에게 비공개)')}</span>
          </label>
          <button
            type="submit"
            disabled={!content.trim() || loading || submitting}
            className="px-3 py-1.5 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? t('등록 중...') : t('댓글 등록')}
          </button>
        </div>
      </form>
    </div>
  );
}
