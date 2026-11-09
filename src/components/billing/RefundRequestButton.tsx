'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';

interface RefundRequestButtonProps {
  payment: any;
  onRefresh: () => void;
  t: (key: string) => string;
}

export function RefundRequestButton({
  payment,
  onRefresh: _onRefresh,
  t,
}: RefundRequestButtonProps) {
  const [loading] = useState(false);

  const isSuccess = payment.status === 'success' || payment.status === 'SUCCESS' || payment.status === 'PAID';
  const isRefunded = payment.status === 'REFUNDED' || payment.status === 'COMPLETED';
  const isPartiallyRefunded = payment.status === 'PARTIALLY_REFUNDED';
  const windowEndMs = payment.refundable_until ? new Date(payment.refundable_until).getTime() : 0;
  const isWindowActive = windowEndMs > Date.now();
  const req = payment.refund_request;
  const isRequested = req && (req.status === 'REQUESTED' || req.status === 'PG_REQUESTED');

  const handleRequestRefund = () => {
    // 후속 B action API 인계 전 환불 신청 기능은 안전하게 준비 중으로 차단한다.
    toast.info(t('고객센터로 문의하시면 빠르게 도와드리겠습니다.'));
  };

  if (isRefunded) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-neutral-300">
        {t('환불 완료')}
      </span>
    );
  }

  if (isPartiallyRefunded) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        {t('부분취소')}
      </span>
    );
  }

  if (isRequested) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
          {t('환불 요청 중')}
        </span>
      </div>
    );
  }

  if (isSuccess && isWindowActive) {
    return (
      <div className="inline-flex flex-col items-end gap-1">
        <button
          type="button"
          onClick={handleRequestRefund}
          disabled={loading}
          className="px-2.5 py-1 border border-neutral-300 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 rounded-xl text-xs font-medium cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
        >
          {t('환불 요청')}
        </button>
      </div>
    );
  }

  return null;
}
