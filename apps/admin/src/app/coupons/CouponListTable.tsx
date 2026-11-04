'use client';

import React from 'react';

export interface CouponItem {
  code: string;
  type: 'PERCENT' | 'AMOUNT';
  value: number;
  applies: 'FIRST' | 'RECURRING';
  months?: number;
  modules?: string[];
  max_redemptions: number;
  redemption_count: number;
  per_company_limit: number;
  starts_at: string;
  ends_at: string;
  active: boolean;
}

interface CouponListTableProps {
  coupons: CouponItem[];
  onToggleActive: (code: string, currentActive: boolean) => Promise<void>;
  isProcessing: boolean;
}

export function CouponListTable({ coupons, onToggleActive, isProcessing }: CouponListTableProps) {
  if (coupons.length === 0) {
    return (
      <div className="p-12 text-center text-slate-500 bg-white rounded-xl border border-slate-200">
        등록된 쿠폰이 없습니다.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto bg-white rounded-xl border border-slate-200 shadow-sm">
      <table className="w-full text-left text-sm text-slate-700">
        <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-200">
          <tr>
            <th className="px-4 py-3">쿠폰 코드</th>
            <th className="px-4 py-3">할인 혜택</th>
            <th className="px-4 py-3">적용 방식</th>
            <th className="px-4 py-3">발급/소진 현황</th>
            <th className="px-4 py-3">회사당 한도</th>
            <th className="px-4 py-3">유효 기간</th>
            <th className="px-4 py-3">상태</th>
            <th className="px-4 py-3 text-right">관리</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 font-medium">
          {coupons.map((c) => {
            const isPercent = c.type === 'PERCENT';
            const benefitText = isPercent ? `${c.value}% 할인` : `${new Intl.NumberFormat('ko-KR').format(c.value)}원 할인`;
            const currentCount = c.redemption_count || 0;
            const isExhausted = c.max_redemptions > 0 && currentCount >= c.max_redemptions;
            const startStr = (c.starts_at || '').slice(0, 10);
            const endStr = (c.ends_at || '').slice(0, 10);

            return (
              <tr key={c.code} className="hover:bg-slate-50/50 transition-colors">
                <td className="px-4 py-3.5 font-bold font-mono text-slate-900">{c.code}</td>
                <td className="px-4 py-3.5 text-blue-600 font-bold">{benefitText}</td>
                <td className="px-4 py-3.5">
                  <span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700">
                    {c.applies === 'FIRST' ? '첫 결제' : '반복 구독'}
                  </span>
                </td>
                <td className="px-4 py-3.5">
                  <span className={isExhausted ? 'text-red-500 font-bold' : 'text-slate-800'}>
                    {currentCount} / {c.max_redemptions}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-slate-600">{c.per_company_limit ?? 1}회</td>
                <td className="px-4 py-3.5 text-xs text-slate-500">
                  {startStr} ~ {endStr}
                </td>
                <td className="px-4 py-3.5">
                  {c.active ? (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      활성
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200">
                      비활성
                    </span>
                  )}
                </td>
                <td className="px-4 py-3.5 text-right">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => onToggleActive(c.code, c.active)}
                    className={`px-3 py-1 rounded text-xs font-bold transition-all ${
                      c.active
                        ? 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-200'
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                    }`}
                  >
                    {c.active ? '비활성화' : '활성화'}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
