'use client';

import { History } from 'lucide-react';
import { usePaymentHistory } from '@/hooks/useSubscriptionsAdmin';
import { formatKstDateTime } from '@/lib/kst';

export function PaymentHistory({ uid }: { uid: string }) {
  const { payments, loading } = usePaymentHistory(uid);

  if (loading) return <div className="p-6 text-sm text-neutral-500 text-center animate-pulse">결제 내역을 불러오는 중...</div>;

  return (
    <div className="p-4 sm:p-6 bg-white dark:bg-neutral-900 m-2 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h4 className="text-sm font-bold mb-4 flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
        <History className="w-4 h-4 text-indigo-500" /> 상세 결제 내역
      </h4>
      {payments.length === 0 ? (
        <div className="text-sm text-neutral-500 bg-neutral-50 dark:bg-neutral-800/50 p-4 rounded-lg text-center">결제 내역이 없습니다. (무료 체험판 또는 결제 이력 없음)</div>
      ) : (
        <div className="space-y-3 max-h-[260px] overflow-y-auto pr-2">
          {payments.map(p => (
            <div key={p.id} className="flex justify-between items-center text-sm p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg border border-neutral-100 dark:border-neutral-800">
              <div className="flex flex-col gap-1">
                <div className="font-extrabold text-neutral-900 dark:text-white text-base">
                  {p.amount ? Number(p.amount).toLocaleString('ko-KR') : 0}원
                </div>
                <div className="text-xs text-neutral-500">
                  결제일시: {formatKstDateTime(p.created_at, 'locale') || '-'}
                  {p.paymentId && <span className="ml-2 text-neutral-400">결제번호: {p.paymentId}</span>}
                </div>
              </div>
              <div>
                <span className={`px-2.5 py-1 text-xs font-bold rounded-md ${
                  p.status === 'success' 
                    ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' 
                    : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                }`}>
                  {p.status === 'success' ? '결제 완료' : p.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
