'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import { useApiClient } from '@/lib/apiClient';
import { formatKstDateTime } from '@/lib/kst';

interface RefundRequestButtonProps {
  payment: any;
  onRefresh: () => void;
  t: (key: string) => string;
}

export function RefundRequestButton({
  payment,
  onRefresh,
  t,
}: RefundRequestButtonProps) {
  const apiFetch = useApiClient();
  const [loading, setLoading] = useState(false);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  const isSuccess = payment.status === 'success' || payment.status === 'SUCCESS';
  const windowEndMs = payment.refundable_until ? new Date(payment.refundable_until).getTime() : 0;
  const isWindowActive = windowEndMs > Date.now();
  const req = payment.refund_request;
  const isRequested = req && (req.status === 'REQUESTED' || req.status === 'PG_REQUESTED');

  const handleRequestRefund = async () => {
    if (!window.confirm(t('환불을 요청하시겠습니까? 관련 약관에 따라 검토 및 처리가 진행됩니다.'))) {
      return;
    }
    setLoading(true);
    setRejectionReason(null);
    try {
      const res = await apiFetch('/api/billing/refund-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({ paymentId: payment.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(t('환불 요청이 정상적으로 접수되었습니다.'));
        onRefresh();
      } else if (res.status === 409) {
        let msg = t('환불이 불가능합니다.');
        if (data.error === 'WINDOW_PASSED') {
          msg = t('환불 가능 기간(결제일로부터 7일)이 지났습니다.');
        } else if (data.error === 'USED') {
          const mod = data.evidence?.module ? `[${data.evidence.module}] ` : '';
          const time = data.evidence?.at ? ` (${formatKstDateTime(data.evidence.at, 'locale')})` : '';
          msg = t('시스템 사용 이력이 존재하여 환불이 불가합니다.') + (mod || time ? ` (${mod}${time})` : '');
        } else if (data.error === 'NOT_PG_PAYMENT') {
          msg = t('전액 크레딧 결제 건은 고객센터로 문의해 주세요.');
        }
        setRejectionReason(msg);
        toast.error(msg);
      } else {
        toast.error(data.message || data.error || t('환불 요청 중 오류가 발생했습니다.'));
      }
    } catch (err: any) {
      toast.error(err.message || t('네트워크 오류가 발생했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCancelRefund = async () => {
    if (!window.confirm(t('진행 중인 환불 요청을 취소하시겠습니까?'))) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/billing/refund-requests/${payment.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        toast.success(t('환불 요청이 취소되었습니다.'));
        onRefresh();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || t('환불 요청 취소에 실패했습니다.'));
      }
    } catch (err: any) {
      toast.error(err.message || t('네트워크 오류가 발생했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  if (req?.status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-neutral-300">
        {t('환불 완료')}
      </span>
    );
  }

  if (isRequested) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
          {t('환불 요청 중')}
        </span>
        <button
          onClick={handleCancelRefund}
          disabled={loading}
          className="px-2 py-1 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-600 dark:text-neutral-400 rounded-lg text-xs transition-colors"
        >
          {loading ? '...' : t('취소')}
        </button>
      </div>
    );
  }

  if (isSuccess && isWindowActive) {
    return (
      <div className="inline-flex flex-col items-end gap-1">
        <button
          onClick={handleRequestRefund}
          disabled={loading}
          className="px-2.5 py-1 border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl text-xs font-bold transition-colors"
        >
          {loading ? t('처리 중...') : t('환불 요청')}
        </button>
        {rejectionReason && (
          <span className="text-[11px] text-red-500 max-w-[200px] text-right">
            {rejectionReason}
          </span>
        )}
      </div>
    );
  }

  return null;
}
