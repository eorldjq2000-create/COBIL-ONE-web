"use client";

import React, { useState, useEffect } from 'react';
import { Search, ChevronDown, ChevronUp } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2Fetch } from "@/lib/v2/client";

interface LedgerEntry {
  occurred_at: string;
  type: 'SALE' | 'COLLECTION' | 'RETURN';
  amount: number;
  ref_type: string;
  ref_id: string;
  balance: number;
}

function ClientLedgerDetail({ clientId }: { clientId: string }) {
  const { t, formatCurrency } = useLanguage();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['sales_receivables_entries', clientId],
    queryFn: async () => {
      const res = await v2Fetch<any>(`/api/v2/r/sales-orders?party_id=${encodeURIComponent(clientId)}`).catch(() => ({ rows: [] }));
      const rows = res?.rows || [];
      return rows.map((r: any) => ({
        occurred_at: r.created_at || new Date().toISOString(),
        type: 'SALE' as const,
        amount: Number(r.total_amount || 0),
        ref_type: 'SALES_ORDER',
        ref_id: r.document_no || r.id,
        balance: Number(r.total_amount || 0),
      })) as LedgerEntry[];
    },
    staleTime: 30 * 1000,
  });

  if (isLoading) return <div className="py-4 text-center text-xs text-gray-400">{t('로딩 중...')}</div>;
  if (isError) return <div className="py-4 text-center text-xs text-red-500">{t('원장 내역을 불러오지 못했습니다.')}</div>;
  const entries: LedgerEntry[] = data || [];
  if (entries.length === 0) return <div className="py-4 text-center text-xs text-gray-400">{t('원장 내역이 없습니다.')}</div>;

  return (
    <div className="overflow-x-auto border-t border-gray-100 dark:border-neutral-800 pt-2">
      <table className="w-full text-left text-[11px]">
        <thead>
          <tr className="border-b border-gray-100 dark:border-neutral-800 text-gray-400">
            <th className="py-1.5 px-2">{t('일자')}</th>
            <th className="py-1.5 px-2">{t('구분')}</th>
            <th className="py-1.5 px-2 text-right">{t('금액')}</th>
            <th className="py-1.5 px-2 text-right">{t('잔액')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 dark:divide-neutral-850">
          {entries.map((entry, idx) => {
            const isSale = entry.type === 'SALE';
            const isReturn = entry.type === 'RETURN';
            const badgeCls = isSale
              ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
              : isReturn
              ? 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
              : 'bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-400';
            const amtCls = isSale ? 'text-blue-600' : isReturn ? 'text-neutral-600 dark:text-neutral-400' : 'text-green-600';
            const badgeText = isSale ? t('매출') : isReturn ? t('반품') : t('수금');
            return (
              <tr key={`${entry.ref_id || idx}-${entry.occurred_at}`} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/40">
                <td className="py-1.5 px-2 text-gray-600 dark:text-gray-300">{entry.occurred_at}</td>
                <td className="py-1.5 px-2">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${badgeCls}`}>{badgeText}</span>
                </td>
                <td className={`py-1.5 px-2 text-right font-semibold ${amtCls}`}>
                  {isSale ? formatCurrency(entry.amount) : `-${formatCurrency(Math.abs(entry.amount))}`}
                </td>
                <td className="py-1.5 px-2 text-right font-extrabold text-gray-900 dark:text-white">
                  {formatCurrency(entry.balance)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface ClientReceivablesAccordionProps {
  clientReceivables: any[];
}

export default function ClientReceivablesAccordion({ clientReceivables }: ClientReceivablesAccordionProps) {
  const { t, formatCurrency } = useLanguage();
  const [receiveSearch, setReceiveSearch] = useState('');
  const [expandedClient, setExpandedClient] = useState<string | null>(null);

  const filteredReceivables = clientReceivables.filter(c =>
    c.name.toLowerCase().includes(receiveSearch.toLowerCase())
  );

  const {
    paginatedData: paginatedReceivables,
    currentPage: currentRecPage,
    totalPages: totalRecPages,
    totalCount: totalRecCount,
    itemsPerPage: recItemsPerPage,
    setCurrentPage: setRecPage,
    resetPage: resetRecPage,
  } = usePagination(filteredReceivables, 10);

  useEffect(() => {
    resetRecPage();
  }, [receiveSearch, resetRecPage]);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
        <h3 className="font-extrabold text-gray-800 dark:text-gray-100 text-sm">{t('📊 거래처별 미수금 분석 (아코디언)')}</h3>
        <div className="relative max-w-xs">
          <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t('거래처 검색...')}
            value={receiveSearch}
            onChange={e => setReceiveSearch(e.target.value)}
            className="pl-8 pr-3 py-1 border border-gray-300 dark:border-neutral-700 bg-transparent rounded-lg text-xs"
          />
        </div>
      </div>

      <div className="space-y-2">
        {filteredReceivables.length === 0 ? (
          <div className="py-8 text-center text-xs text-gray-400">{t('등록된 거래처 미수금 데이터가 없습니다.')}</div>
        ) : (
          paginatedReceivables.map(c => {
            const isExpanded = expandedClient === c.name;
            const rate = c.totalSales > 0 ? Math.round((c.totalCollected / c.totalSales) * 100) : 0;
            return (
              <div key={c.name} className="border border-gray-100 dark:border-neutral-800 rounded-xl overflow-hidden text-xs">
                <div
                  onClick={() => setExpandedClient(isExpanded ? null : c.name)}
                  className="p-3 bg-gray-50/50 dark:bg-neutral-850 hover:bg-gray-100
                    dark:hover:bg-neutral-800 transition flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-900 dark:text-white">{c.name}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${c.receivable > 0 ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-700'}`}>
                      {c.receivable > 0 ? t('미수금 보유') : t('완납')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="font-extrabold text-red-500">{formatCurrency(c.receivable)}</span>
                      <span className="text-[10px] text-gray-400 block">{t('수금율')}{rate}%</span>
                    </div>
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-3 bg-white dark:bg-neutral-900 border-t border-gray-100 dark:border-neutral-800 space-y-3 animate-in fade-in">
                    <div className="flex flex-wrap justify-between gap-1 text-[11px] text-gray-500">
                      <span>{t('총 누적 매출:')} <strong>{formatCurrency(c.totalSales)}</strong></span>
                      {Number(c.totalReturned || 0) > 0 && (
                        <span>{t('총 반품:')} <strong className="text-neutral-600 dark:text-neutral-400">-{formatCurrency(c.totalReturned || 0)}</strong></span>
                      )}
                      <span>{t('총 수금 완료:')} <strong className="text-green-600">{formatCurrency(c.totalCollected)}</strong></span>
                    </div>
                    <div className="w-full bg-gray-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-indigo-500 h-full rounded-full" style={{ width: `${Math.min(100, rate)}%` }} />
                    </div>

                    {c.client_id ? (
                      <ClientLedgerDetail clientId={c.client_id} />
                    ) : (
                      <div className="py-3 text-center text-xs text-gray-400 border-t border-gray-100 dark:border-neutral-800">
                        {t('거래처가 지정되지 않은 옛 기록입니다')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="mt-4">
        <Pagination
          currentPage={currentRecPage} totalPages={totalRecPages}
          totalCount={totalRecCount} itemsPerPage={recItemsPerPage} onPageChange={setRecPage}
        />
      </div>
    </div>
  );
}
