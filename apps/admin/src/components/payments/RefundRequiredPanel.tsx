'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { formatKstDateTime } from '@/lib/kst';
import { AlertCircle, RefreshCcw } from 'lucide-react';

import { RefundRequiredPaymentItem } from '@/lib/billing/refundRequiredStatuses';

export type RefundRequiredPayment = RefundRequiredPaymentItem;

const STATUS_KOREAN_DESC: Record<string, string> = {
  COMPANY_NOT_FOUND_REFUND_REQUIRED: '회사 없음',
  EXPIRED_PAID_REFUND_REQUIRED: '만료 후 결제',
  RENEWAL_AMOUNT_MISMATCH_REFUND_REQUIRED: '갱신 금액 불일치',
  REVISION_MISMATCH_REFUND_REQUIRED: '요금표 변경',
  SEAT_BELOW_ASSIGNED_REFUND_REQUIRED: '배정 인원 초과',
  SUPERSEDED_REFUND_REQUIRED: '대체된 결제',
  LEGACY_PENDING_REVIEW_REQUIRED: '옛 결제 검토',
};

export function RefundRequiredPanel() {
  const [items, setItems] = useState<RefundRequiredPayment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { currentUser } = useAuth();

  const fetchRefundRequired = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const token = await currentUser?.getIdToken();
      if (!token) {
        setIsLoading(false);
        return;
      }

      const res = await fetch('/api/admin/payments/refund-required', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || '환불 필요 결제 목록을 불러오지 못했습니다.');
      }

      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    fetchRefundRequired();
  }, [fetchRefundRequired]);

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-red-200 dark:border-red-900/50 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">
            환불 필요 결제 목록
          </h2>
          {items.length > 0 && (
            <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
              {items.length}건
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={fetchRefundRequired}
          disabled={isLoading}
          className="flex items-center px-3 py-1.5 text-xs text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-lg transition-colors"
        >
          <RefreshCcw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 rounded-lg text-sm text-amber-800 dark:text-amber-300">
        포트원 콘솔에서 환불한 뒤 고객에게 안내하세요.
      </div>

      {errorMessage && (
        <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 rounded-lg text-sm text-red-700 dark:text-red-300">
          {errorMessage}
        </div>
      )}

      <div className="overflow-x-auto border border-gray-100 dark:border-neutral-800 rounded-lg">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-neutral-800 text-sm">
          <thead className="bg-gray-50 dark:bg-neutral-800 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3">결제ID</th>
              <th className="px-4 py-3">회사코드</th>
              <th className="px-4 py-3">금액</th>
              <th className="px-4 py-3">상태</th>
              <th className="px-4 py-3">사유</th>
              <th className="px-4 py-3">시각</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-neutral-900 divide-y divide-gray-200 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-500 dark:text-gray-400">
                  환불 필요 결제 목록을 불러오는 중입니다...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-500 dark:text-gray-400">
                  환불이 필요한 결제가 없습니다.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const desc = item.status ? STATUS_KOREAN_DESC[item.status] || '' : '';
                const timeStr = formatKstDateTime(item.updated_at || item.created_at, 'locale');
                return (
                  <tr key={item.paymentId} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                    <td className="px-4 py-3 font-mono text-xs text-gray-900 dark:text-white max-w-xs truncate" title={item.paymentId}>
                      {item.paymentId}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-700 dark:text-gray-300">
                      {item.company_code || '-'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-gray-900 dark:text-white whitespace-nowrap">
                      {item.amount !== null ? `₩${item.amount.toLocaleString()}` : '-'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                        {item.status || '-'}
                      </div>
                      {desc && (
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {desc}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-300 max-w-sm truncate" title={item.error || '-'}>
                      {item.error || '-'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {timeStr || '-'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
