'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import { formatKstDateTime } from '@/lib/kst';

export interface SubscriptionRefundTableProps {
  items: any[];
  onRefresh: () => void;
}

export function SubscriptionRefundTable({ items, onRefresh }: SubscriptionRefundTableProps) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  const handleApprove = async (item: any) => {
    const amount = item.amount || 0;
    const isCreditOnly = amount === 0 && (item.credits_applied || 0) > 0;
    const confirmMsg = isCreditOnly 
      ? `크레딧 결제입니다. ${item.credits_applied.toLocaleString()} 크레딧을 복원합니다. 계속하시겠습니까?`
      : `${amount.toLocaleString()}원을 PortOne으로 취소합니다. 계속하시겠습니까?`;

    if (!window.confirm(confirmMsg)) return;

    setLoadingId(item.id);
    setRowErrors((prev) => ({ ...prev, [item.id]: '' }));

    try {
      const res = await fetch('/api/admin/subscription-refunds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', requestId: item.id }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 502 || data.error?.includes('CANCELLABLE_MISMATCH')) {
          const errMsg = 'PG 확인 필요: 취소가능액 불일치 — PortOne 콘솔에서 확인 후 다시 시도';
          setRowErrors((prev) => ({ ...prev, [item.id]: errMsg }));
          toast.error(errMsg);
        } else {
          toast.error(data.error || '환불 승인에 실패했습니다.');
        }
        return;
      }

      toast.success('구독 환불이 정상 승인되었습니다.');
      onRefresh();
    } catch {
      toast.error('환불 승인 처리 중 네트워크 오류가 발생했습니다.');
    } finally {
      setLoadingId(null);
    }
  };

  const handleReject = async (item: any) => {
    let reason = window.prompt('반려 사유를 입력하세요 (필수, 1~200자):');
    if (reason === null) return;
    let trimmed = reason.trim();
    
    // 소비자 철회는 자동 승인 대상이므로 관리자가 반려할 때 경고를 줍니다.
    if (item.rule === 'CONSUMER_WITHDRAWAL_7D') {
      const confirmWarning = window.confirm('소비자 단순 변심에 의한 철회는 법적 환불 대상이므로 반려에 유의하세요. 정말 반려하시겠습니까?');
      if (!confirmWarning) return;
    }

    if (!trimmed) {
      alert('반려 사유는 필수 입력입니다.');
      return;
    }
    if (trimmed.length > 200) {
      alert('반려 사유는 200자 이하여야 합니다.');
      return;
    }

    setLoadingId(item.id);
    try {
      const res = await fetch('/api/admin/subscription-refunds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reject', requestId: item.id, reason: trimmed }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast.error(data.error || '환불 반려 처리에 실패했습니다.');
        return;
      }

      toast.success('구독 환불 요청이 반려되었습니다.');
      onRefresh();
    } catch {
      toast.error('반려 처리 중 네트워크 오류가 발생했습니다.');
    } finally {
      setLoadingId(null);
    }
  };

  if (items.length === 0) {
    return (
      <div className="p-8 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-neutral-500">
        대기 중인 구독 환불 요청이 없습니다.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm">
      <table className="w-full text-left border-collapse text-sm">
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/50 text-neutral-600 dark:text-neutral-300">
            <th scope="col" className="p-4 font-semibold">요청일시</th>
            <th scope="col" className="p-4 font-semibold">회사</th>
            <th scope="col" className="p-4 font-semibold">결제 종류</th>
            <th scope="col" className="p-4 font-semibold">규칙</th>
            <th scope="col" className="p-4 font-semibold">환불액 (크레딧)</th>
            <th scope="col" className="p-4 font-semibold">상태</th>
            <th scope="col" className="p-4 font-semibold text-right">처리</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {items.map((item) => {
            const isLoading = loadingId === item.id;
            const errorMsg = rowErrors[item.id];
            const isPgRequested = item.status === 'PG_REQUESTED';
            const amount = item.amount || 0;
            const credits = item.credits_applied || 0;
            
            let ruleText = item.rule;
            if (ruleText === 'CONSUMER_WITHDRAWAL_7D') ruleText = '소비자 단순변심 (7일)';
            if (ruleText === 'UNUSED_7D') ruleText = '미사용 전액 (7일)';

            return (
              <React.Fragment key={item.id}>
                <tr className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                  <td className="p-4 text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                    {formatKstDateTime(item.requested_at) || '-'}
                  </td>
                  <td className="p-4 font-medium text-neutral-900 dark:text-white">
                    <div>{item.company_name || item.company_code}</div>
                    <div className="text-xs text-neutral-400">{item.company_code}</div>
                  </td>
                  <td className="p-4 text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                    {item.charge_kind || 'INITIAL'}
                  </td>
                  <td className="p-4 text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                    {ruleText}
                  </td>
                  <td className="p-4 font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                    {amount.toLocaleString()}원 {credits > 0 && `(+${credits.toLocaleString()}C)`}
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    {isPgRequested ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                        PG 요청 중
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400">
                        대기
                      </span>
                    )}
                  </td>
                  <td className="p-4 text-right whitespace-nowrap space-x-2">
                    <button
                      onClick={() => handleApprove(item)}
                      disabled={isLoading}
                      aria-busy={isLoading}
                      className={`px-3 py-1.5 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${
                        isPgRequested ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      {isLoading ? (isPgRequested ? '처리 중...' : '승인 중...') : (isPgRequested ? '다시 시도' : '승인')}
                    </button>
                    <button
                      onClick={() => handleReject(item)}
                      disabled={isLoading}
                      aria-busy={isLoading}
                      className="px-3 py-1.5 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 rounded-lg text-xs font-medium transition-colors disabled:opacity-50"
                    >
                      반려
                    </button>
                  </td>
                </tr>
                {errorMsg && (
                  <tr className="bg-red-50 dark:bg-red-950/20">
                    <td colSpan={8} className="p-3 text-xs text-red-600 dark:text-red-400 font-medium">
                      ⚠️ {errorMsg}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
