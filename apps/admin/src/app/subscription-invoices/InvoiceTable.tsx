'use client';

import React, { useState } from 'react';
import { SubscriptionInvoiceDoc } from '@/lib/subscriptionInvoice/types';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';
import { RefreshCw, RotateCcw, Send, FileMinus } from 'lucide-react';
import { toast } from 'sonner';

interface Props {
  invoices: SubscriptionInvoiceDoc[];
  onRefresh: () => void;
}

export function InvoiceTable({ invoices, onRefresh }: Props) {
  const [processingId, setProcessingId] = useState<string | null>(null);

  const handleRetry = async (invoice_id: string) => {
    setProcessingId(invoice_id);
    try {
      const res = await fetch(`/api/admin/subscription-invoices/${invoice_id}/retry`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || '재시도 요청에 실패했습니다.');
      } else {
        toast.success('발행 재시도가 완료되었습니다.');
        onRefresh();
      }
    } catch {
      toast.error('네트워크 오류가 발생했습니다.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleRequestBizInfo = async (invoice_id: string) => {
    setProcessingId(invoice_id);
    try {
      const res = await fetch(`/api/admin/subscription-invoices/${invoice_id}/request-bizinfo`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error('사업자정보 등록 요청에 실패했습니다.');
      } else {
        toast.success('고객사에 사업자정보 등록 요청 알림을 기록했습니다.');
        onRefresh();
      }
    } catch {
      toast.error('네트워크 오류가 발생했습니다.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleRefund = async (invoice_id: string) => {
    if (!confirm('이 건에 대해 환불 수정세금계산서를 발행하시겠습니까?')) return;
    setProcessingId(invoice_id);
    try {
      const res = await fetch(`/api/admin/subscription-invoices/${invoice_id}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: '관리자 수동 환불 수정발행' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || '환불 수정발행 실패');
      } else {
        toast.success('환불 수정세금계산서가 발행되었습니다.');
        onRefresh();
      }
    } catch {
      toast.error('네트워크 오류가 발생했습니다.');
    } finally {
      setProcessingId(null);
    }
  };

  if (!invoices || invoices.length === 0) {
    return (
      <div className="p-12 text-center text-neutral-500 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
        조회된 구독료 세금계산서 내역이 없습니다.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm">
      <table className="w-full text-left border-collapse text-sm">
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 bg-neutral-50/50 dark:bg-neutral-800/40 font-medium">
            <th className="py-3 px-4">결제 ID / 구분</th>
            <th className="py-3 px-4">회사코드</th>
            <th className="py-3 px-4 text-right">공급가액</th>
            <th className="py-3 px-4 text-right">세액</th>
            <th className="py-3 px-4 text-right">총액</th>
            <th className="py-3 px-4 text-center">발행상태</th>
            <th className="py-3 px-4">관리번호</th>
            <th className="py-3 px-4">생성시각</th>
            <th className="py-3 px-4 text-center">작업</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {invoices.map((inv) => {
            const isWorking = processingId === inv.invoice_id;
            return (
              <tr key={inv.invoice_id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30">
                <td className="py-3 px-4 font-mono text-xs">
                  <div>{inv.payment_id}</div>
                  {inv.issue_type === 'MODIFY' && (
                    <span className="text-[10px] text-rose-500 font-semibold">(수정발행)</span>
                  )}
                </td>
                <td className="py-3 px-4 font-medium text-neutral-900 dark:text-neutral-100">{inv.company_code}</td>
                <td className="py-3 px-4 text-right font-mono">{new Intl.NumberFormat('ko-KR').format(inv.supply ?? 0)}원</td>
                <td className="py-3 px-4 text-right font-mono">{new Intl.NumberFormat('ko-KR').format(inv.vat ?? 0)}원</td>
                <td className="py-3 px-4 text-right font-mono font-semibold">{new Intl.NumberFormat('ko-KR').format(inv.amount ?? 0)}원</td>
                <td className="py-3 px-4 text-center">
                  <InvoiceStatusBadge status={inv.status} />
                </td>
                <td className="py-3 px-4 font-mono text-xs text-neutral-500">{inv.mgt_key || '-'}</td>
                <td className="py-3 px-4 text-xs text-neutral-500">{inv.created_at?.slice(0, 16).replace('T', ' ')}</td>
                <td className="py-3 px-4 text-center">
                  <div className="flex items-center justify-center gap-1.5">
                    {(inv.status === 'FAILED' || inv.status === 'PROVIDER_NOT_CONFIGURED' || inv.status === 'PENDING') && (
                      <button
                        onClick={() => handleRetry(inv.invoice_id)}
                        disabled={isWorking}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-1"
                        title="재시도"
                      >
                        <RotateCcw className={`w-3 h-3 ${isWorking ? 'animate-spin' : ''}`} />
                        재시도
                      </button>
                    )}
                    {inv.status === 'BLOCKED_NO_BIZINFO' && (
                      <button
                        onClick={() => handleRequestBizInfo(inv.invoice_id)}
                        disabled={isWorking}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 inline-flex items-center gap-1"
                        title="사업자정보 등록 요청"
                      >
                        <Send className="w-3 h-3" />
                        정보요청
                      </button>
                    )}
                    {inv.status === 'ISSUED' && inv.issue_type !== 'MODIFY' && (
                      <button
                        onClick={() => handleRefund(inv.invoice_id)}
                        disabled={isWorking}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg text-rose-600 border border-rose-200 hover:bg-rose-50 inline-flex items-center gap-1"
                        title="환불 수정발행"
                      >
                        <FileMinus className="w-3 h-3" />
                        환불수정
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
