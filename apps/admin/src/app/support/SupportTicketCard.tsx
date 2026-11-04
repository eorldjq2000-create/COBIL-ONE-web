'use client';

import {
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
  Building,
  User,
} from 'lucide-react';
import { formatKstDateTime } from '@/lib/kst';
import { TicketReplyForm } from '@/components/support/TicketReplyForm';

interface SupportTicketCardProps {
  ticket: any;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSubmitReply: (ticketId: string, reply: string) => Promise<{ success: boolean; audited?: boolean; error?: string }>;
}

export function SupportTicketCard({
  ticket: t,
  isExpanded,
  onToggleExpand,
  onSubmitReply,
}: SupportTicketCardProps) {
  const isClosed = t.status === 'closed';
  const companyDisplay = t.company_name || t.company_code || '개인';

  return (
    <div className="bg-white dark:bg-neutral-800/90 border border-neutral-200 dark:border-neutral-700/60 rounded-2xl overflow-hidden shadow-xs transition-shadow">
      <div
        onClick={onToggleExpand}
        className="p-4 flex items-center justify-between gap-4 cursor-pointer hover:bg-neutral-50/60 dark:hover:bg-neutral-750 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg shrink-0 ${
              isClosed
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
            }`}
          >
            {isClosed ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
            {isClosed ? '답변완료' : '대기중'}
          </span>
          <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100 truncate">
            {t.title}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400 shrink-0">
          <span className="hidden md:inline-flex items-center gap-1">
            <Building className="w-3 h-3" />
            {companyDisplay}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1">
            <User className="w-3 h-3" />
            {t.user_name || t.email || '익명'}
          </span>
          <span>{formatKstDateTime(t.created_at_ms)}</span>
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </div>

      {isExpanded && (
        <div className="px-5 pb-5 pt-2 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/30 dark:bg-neutral-900/30 space-y-4">
          <div>
            <h4 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-1">문의 내용</h4>
            <div className="p-3 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200/80 dark:border-neutral-800 text-sm text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
              {t.content}
            </div>
          </div>

          {isClosed && t.reply && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <h4 className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">등록된 답변</h4>
                <span className="text-[11px] text-neutral-400">
                  {t.replied_by_email ? `${t.replied_by_email} · ` : ''}
                  {t.replied_at_ms ? formatKstDateTime(t.replied_at_ms) : ''}
                </span>
              </div>
              <div className="p-3 bg-emerald-50/40 dark:bg-emerald-950/20 rounded-xl border border-emerald-100 dark:border-emerald-900/30 text-sm text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                {t.reply}
              </div>
            </div>
          )}

          <TicketReplyForm
            ticketId={t.id}
            currentReply={t.reply}
            isClosed={isClosed}
            onSubmitReply={onSubmitReply}
          />
        </div>
      )}
    </div>
  );
}
