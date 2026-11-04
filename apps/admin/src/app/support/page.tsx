'use client';

import { useState } from 'react';
import { useSupportInbox } from '@/hooks/useSupportInbox';
import {
  Headphones,
  RotateCw,
  Search,
  AlertCircle,
} from 'lucide-react';
import { TicketStatusFilter } from '@/lib/support/supportReply';
import { SupportTicketCard } from './SupportTicketCard';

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

      {truncated && (
        <div className="flex items-center gap-2 p-3 text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 rounded-xl">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>최근 300건의 문의를 불러왔습니다. 필요한 경우 회사명 또는 코드로 검색해주세요.</span>
        </div>
      )}

      <div className="p-4 bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700/60 rounded-2xl shadow-sm space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-4">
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
          tickets.map((t) => (
            <SupportTicketCard
              key={t.id}
              ticket={t}
              isExpanded={expandedId === t.id}
              onToggleExpand={() => toggleExpand(t.id)}
              onSubmitReply={submitReply}
            />
          ))
        )}
      </div>
    </div>
  );
}
