'use client';

import React from 'react';

export interface RedemptionItem {
  id: string;
  coupon_code: string;
  company_code: string;
  payment_id: string;
  discount_amount: number;
  final_amount: number;
  status: 'ACTIVE' | 'REFUNDED';
  redeemed_at?: string | { seconds?: number };
}

interface RedemptionListTableProps {
  redemptions: RedemptionItem[];
}

export function RedemptionListTable({ redemptions }: RedemptionListTableProps) {
  if (redemptions.length === 0) {
    return (
      <div className="p-12 text-center text-slate-500 bg-white rounded-xl border border-slate-200">
        쿠폰 사용 내역이 없습니다.
      </div>
    );
  }

  const formatRedeemedAt = (val: unknown) => {
    if (!val) return '-';
    if (typeof val === 'string') return val.slice(0, 19).replace('T', ' ');
    if (typeof (val as { seconds?: number })?.seconds === 'number') {
      return new Date((val as { seconds: number }).seconds * 1000).toISOString().slice(0, 19).replace('T', ' ');
    }
    return '-';
  };

  return (
    <div className="overflow-x-auto bg-white rounded-xl border border-slate-200 shadow-sm">
      <table className="w-full text-left text-sm text-slate-700">
        <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
          <tr>
            <th className="px-4 py-3">쿠폰 코드</th>
            <th className="px-4 py-3">회사 코드</th>
            <th className="px-4 py-3">결제 ID</th>
            <th className="px-4 py-3">할인 금액</th>
            <th className="px-4 py-3">실결제 금액</th>
            <th className="px-4 py-3">상태</th>
            <th className="px-4 py-3 text-right">사용 일시</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 font-medium">
          {redemptions.map((r) => {
            const isRefunded = r.status === 'REFUNDED';
            return (
              <tr key={r.id} className="hover:bg-slate-50/50 transition-colors">
                <td className="px-4 py-3.5 font-bold font-mono text-slate-900">{r.coupon_code}</td>
                <td className="px-4 py-3.5 font-mono text-slate-700">{r.company_code}</td>
                <td className="px-4 py-3.5 font-mono text-xs text-slate-500">{r.payment_id}</td>
                <td className="px-4 py-3.5 text-blue-600 font-bold">
                  -{new Intl.NumberFormat('ko-KR').format(Number(r.discount_amount || 0))}원
                </td>
                <td className="px-4 py-3.5 font-bold text-slate-900">
                  {new Intl.NumberFormat('ko-KR').format(Number(r.final_amount || 0))}원
                </td>
                <td className="px-4 py-3.5">
                  {isRefunded ? (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                      환불 복원
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      사용 완료
                    </span>
                  )}
                </td>
                <td className="px-4 py-3.5 text-xs text-slate-500 text-right">
                  {formatRedeemedAt(r.redeemed_at)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
