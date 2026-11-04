'use client';

import { useState } from 'react';
import { Send, Edit3, Loader2 } from 'lucide-react';

interface TicketReplyFormProps {
  ticketId: string;
  currentReply?: string | null;
  isClosed: boolean;
  onSubmitReply: (ticketId: string, reply: string) => Promise<{ success: boolean; audited?: boolean; error?: string }>;
  onSuccess?: () => void;
}

export function TicketReplyForm({
  ticketId,
  currentReply,
  isClosed,
  onSubmitReply,
  onSuccess,
}: TicketReplyFormProps) {
  const [replyText, setReplyText] = useState(currentReply || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const trimmed = replyText.trim();
  const isTooLong = replyText.length > 2000;
  const canSubmit = trimmed.length > 0 && !isTooLong && !isSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    try {
      const res = await onSubmitReply(ticketId, trimmed);
      if (res.success) {
        onSuccess?.();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const isEdit = isClosed && Boolean(currentReply);

  return (
    <form onSubmit={handleSubmit} className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
      <div className="flex items-center justify-between mb-2">
        <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
          {isEdit ? '답변 수정하기' : '답변 작성하기'}
        </label>
        <span
          className={`text-xs ${
            isTooLong
              ? 'text-red-500 font-bold'
              : 'text-neutral-400 dark:text-neutral-500'
          }`}
        >
          {replyText.length} / 2000자
        </span>
      </div>

      <textarea
        value={replyText}
        onChange={(e) => setReplyText(e.target.value)}
        placeholder="고객에게 안내할 답변 내용을 입력하세요 (최대 2000자)"
        rows={4}
        disabled={isSubmitting}
        maxLength={2100}
        className="w-full p-3 text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 resize-y"
      />

      <div className="flex justify-end mt-2">
        <button
          type="submit"
          disabled={!canSubmit}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl text-white transition-colors ${
            canSubmit
              ? 'bg-blue-600 hover:bg-blue-700 shadow-sm'
              : 'bg-neutral-300 dark:bg-neutral-800 cursor-not-allowed text-neutral-500'
          }`}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>저장 중...</span>
            </>
          ) : isEdit ? (
            <>
              <Edit3 className="w-3.5 h-3.5" />
              <span>답변 수정</span>
            </>
          ) : (
            <>
              <Send className="w-3.5 h-3.5" />
              <span>답변 등록</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
