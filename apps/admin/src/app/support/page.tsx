'use client';

import { useState } from 'react';
import { useSupportInbox } from '@/hooks/useSupportInbox';
import { TicketReplyForm } from '@/components/support/TicketReplyForm';
import { formatKstDateTime } from '@/lib/kst';
import {
  Headphones,
  RotateCw,
  Search,
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle2,
  Building,
  User,
  AlertCircle,
} from 'lucide-react';
import { TicketStatusFilter } from '@/lib/support/supportReply';

export default function SupportPage() {
  const {
    tickets,
    isLoading,
    isRefreshing,
    statusFilter,
    setStatusFilter,
    companyFilter,
    setCompanyFilter,
    truncated,
    fetchTickets,
    submitReply,
  } = useSupportInbox();

  const [expandedId, setExpandedId] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const statusOptions: { label: string; value: TicketStatusFilter }[] = [
    { label: '전체', value: 'all' },
    { label: '대기중', value: 'open' },
    { label: '답변완료', value: 'closed' },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-xl">
            <Headphones className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">고객 문의</h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              고객사 및 개인 회원의 1:1 고객 문의 접수 내역을 확인하고 답변을 작성합니다.
            </p>
          </div>
        </div>
        <button
          onClick={() => fetchTickets(true)}
          disabled={isLoading || isRefreshing}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 disabled:opacity-50 transition-colors shadow-sm self-start sm:self-auto"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      {/* Truncated Notice */}
      {truncated && (
        <div className="flex items-center gap-2 p-3 text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 rounded-xl">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>최근 300건의 문의를 불러왔습니다. 필요한 경우 회사명 또는 코드로 검색해주세요.</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="p-4 bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700/60 rounded-2xl shadow-sm space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-4">
        {/* Status Buttons */}
        <div className="flex items-center gap-1.5 p-1 bg-neutral-100 dark:bg-neutral-900 rounded-xl">
          {statusOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                statusFilter === opt.value
                  ? 'bg-white dark:bg-neutral-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Company Search Input */}
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            placeholder="회사명 또는 코드 (개인은 __none__)"
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Ticket List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-neutral-400 dark:text-neutral-500">
            문의 목록을 불러오는 중입니다...
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center text-xs text-neutral-400 dark:text-neutral-500 bg-white dark:bg-neutral-800/40 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            조회된 문의 내역이 없습니다.
          </div>
        ) : (
          tickets.map((t) => {
            const isClosed = t.status === 'closed';
            const isExpanded = expandedId === t.id;
            const companyDisplay = t.company_name || t.company_code || '개인';

            return (
              <div
                key={t.id}
                className="bg-white dark:bg-neutral-800/90 border border-neutral-200 dark:border-neutral-700/60 rounded-2xl overflow-hidden shadow-xs transition-shadow"
              >
                {/* Row Header */}
                <div
                  onClick={() => toggleExpand(t.id)}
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

                {/* Expanded Details */}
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
                      onSubmitReply={submitReply}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
