'use client';

import { useState, useEffect, useCallback } from 'react';
import { SubscriptionRefundTable } from '@/components/billing/SubscriptionRefundTable';
import { RefreshCw, CreditCard } from 'lucide-react';
import { toast } from 'sonner';

export default function SubscriptionRefundsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/subscription-refunds');
      if (!res.ok) throw new Error('목록 조회 실패');
      const data = await res.json();
      setItems(data.data || []);
    } catch {
      toast.error('구독 환불 대기 목록을 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">구독 환불 관리</h1>
            <p className="text-sm text-neutral-500">고객사가 요청한 구독 환불을 승인 또는 반려합니다.</p>
          </div>
        </div>

        <button
          onClick={fetchItems}
          disabled={isLoading}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-xl text-sm font-medium transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      {isLoading ? (
        <div className="p-12 text-center text-neutral-500 font-medium">
          환불 요청 목록을 불러오는 중...
        </div>
      ) : (
        <SubscriptionRefundTable items={items} onRefresh={fetchItems} />
      )}
    </div>
  );
}
