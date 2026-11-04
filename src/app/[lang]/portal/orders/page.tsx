'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { OrderStatusBadge } from '@/components/portal/OrderStatusBadge';
import { fetchPortalOrders } from '@/lib/portal/client/portalApi';
import type { PortalOrderSummaryView } from '@/lib/portal/client/types';
import { ShoppingCart, ChevronRight, Loader2 } from 'lucide-react';

export default function PortalOrdersPage() {
  const { t } = useLanguage();
  const pathname = usePathname();

  const [orders, setOrders] = useState<PortalOrderSummaryView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState('ALL');

  const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
  const prefix = langMatch ? `/${langMatch[1]}` : '/ko';

  const loadOrders = useCallback(async (cursor?: string) => {
    setLoading(true);
    try {
      const res = await fetchPortalOrders(cursor);
      setOrders(res.orders);
      setNextCursor(res.next_cursor);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleNextPage = () => {
    if (!nextCursor) return;
    setCursorHistory((prev) => [...prev, nextCursor]);
    loadOrders(nextCursor);
  };

  const handlePrevPage = () => {
    const history = [...cursorHistory];
    history.pop();
    const prevCursor = history[history.length - 1];
    setCursorHistory(history);
    loadOrders(prevCursor);
  };

  const filteredOrders = orders.filter((o) => {
    if (selectedFilter === 'ALL') return true;
    if (selectedFilter === 'RECEIVED') return o.stage === 'RECEIVED';
    if (selectedFilter === 'APPROVED') return o.stage === 'APPROVED';
    if (selectedFilter === 'SHIPPED') return o.stage === 'SHIPPED' || o.stage === 'PARTIAL';
    if (selectedFilter === 'DELIVERED') return o.stage === 'DELIVERED';
    if (selectedFilter === 'CANCELED') return o.stage === 'CANCELED' || o.stage === 'REJECTED';
    return true;
  });

  const filterTabs = [
    { key: 'ALL', label: t('전체') },
    { key: 'RECEIVED', label: t('접수') },
    { key: 'APPROVED', label: t('승인') },
    { key: 'SHIPPED', label: t('출하/배송') },
    { key: 'DELIVERED', label: t('완료') },
    { key: 'CANCELED', label: t('취소/반려') },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('주문 조회')}</h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('주문 내역과 진행 상태를 확인하세요')}</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {filterTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSelectedFilter(tab.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              selectedFilter === tab.key
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Orders List / Table */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center text-neutral-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-16 text-center text-xs text-neutral-400 space-y-2">
            <ShoppingCart className="w-8 h-8 mx-auto text-neutral-300" />
            <p>{t('조회된 주문 내역이 없습니다.')}</p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {filteredOrders.map((ord) => (
              <Link
                key={ord.id}
                href={`${prefix}/portal/orders/${ord.id}`}
                className="p-4 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100">
                      {ord.order_number || ord.id}
                    </span>
                    <OrderStatusBadge stage={ord.stage} />
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    <span>{ord.created_at}</span>
                    <span className="mx-1.5">·</span>
                    <span>{t('품목')} {ord.item_count}{t('개')}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="font-bold text-sm text-neutral-900 dark:text-neutral-100">
                      {Intl.NumberFormat('ko-KR').format(ord.total_amount)} {t('원')}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-neutral-400" />
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Pagination footer */}
        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={cursorHistory.length === 0 || loading}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 font-medium"
          >
            {t('이전')}
          </button>
          <span className="text-neutral-400">
            {t('페이지')} {cursorHistory.length + 1}
          </span>
          <button
            type="button"
            onClick={handleNextPage}
            disabled={!nextCursor || loading}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 font-medium"
          >
            {t('다음')}
          </button>
        </div>
      </div>
    </div>
  );
}
