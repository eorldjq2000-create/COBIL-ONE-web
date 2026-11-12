'use client';

import React, { useState, useCallback } from 'react';
import { Printer, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { v2List } from '@/lib/v2/client';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { toKstDateString, formatKstDate } from '@/lib/kst';
import { BUSINESS_INFO } from '@/lib/legal/businessInfo';
import {
  PAGE_SIZE,
  fetchAllPayments,
  isValidPeriod,
  selectStatementRows,
  summarizeStatement,
  type StatementPayment,
} from './paymentStatement.logic';

interface Props {
  onClose: () => void;
  t: (key: string) => string;
  formatCurrency: (val: number) => string;
}

export function PaymentStatementPrint({ onClose, t, formatCurrency }: Props) {
  const [from, setFrom] = useState(`${toKstDateString().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(toKstDateString());

  const load = useCallback(
    (signal: AbortSignal) =>
      fetchAllPayments((offset) =>
        v2List<StatementPayment>('payments', { limit: PAGE_SIZE, offset }, { signal }).then((r) => r.rows)
      ),
    []
  );

  const { data, loading, error } = useV2Query(load);
  const periodValid = isValidPeriod(from, to);
  const allRows = data?.rows ?? [];
  const filteredRows = periodValid ? selectStatementRows(allRows, from, to) : [];
  const summary = summarizeStatement(filteredRows);

  const getStatusText = (status?: string) => {
    if (status === 'PAID') return t('결제 완료');
    if (status === 'PARTIALLY_REFUNDED') return t('부분 환불');
    if (status === 'REFUNDED') return t('환불');
    return status || '-';
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 print-root flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 w-full max-w-3xl rounded-3xl p-6 sm:p-8 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-6 my-8 max-h-[90vh] overflow-y-auto">
          <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
            <div className="flex items-center gap-2 text-sm">
              <input
                type="date"
                aria-label="시작일"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-transparent text-sm"
              />
              <span>~</span>
              <input
                type="date"
                aria-label="종료일"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-transparent text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!periodValid || filteredRows.length === 0 || loading}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                {t('인쇄 / PDF 저장')}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="닫기"
                className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {!periodValid && (
            <p className="no-print text-sm text-rose-500 font-medium">
              {t('시작일이 종료일보다 늦습니다')}
            </p>
          )}

          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-4">
              <div>
                <h2 className="text-2xl font-black text-neutral-900 dark:text-white">{t('결제 내역서')}</h2>
                <p className="text-xs text-neutral-500 mt-1">
                  {t('기간')} {from} ~ {to} · {t('발행일')} {toKstDateString()}
                </p>
              </div>
              <div className="text-xs text-neutral-500 sm:text-right">
                <div>{BUSINESS_INFO.companyName}</div>
                <div>{BUSINESS_INFO.businessNumber}</div>
              </div>
            </div>

            {loading ? (
              <div className="p-12 text-center text-neutral-400">{t('결제 내역을 불러오는 중입니다...')}</div>
            ) : error ? (
              <div className="p-12 text-center text-rose-500 font-bold">{t('결제 내역을 불러오지 못했습니다')}</div>
            ) : filteredRows.length === 0 ? (
              <div className="p-12 text-center text-neutral-400">{t('이 기간에 결제 내역이 없습니다')}</div>
            ) : (
              <>
                {data?.truncated && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    {t('결제가 2,000건을 넘어 최근 2,000건만 포함했습니다')}
                  </p>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-700 text-neutral-500 font-semibold">
                        <th className="py-2.5 px-3">{t('결제일')}</th>
                        <th className="py-2.5 px-3">{t('주문 번호')}</th>
                        <th className="py-2.5 px-3">{t('상태')}</th>
                        <th className="py-2.5 px-3 text-right">{t('금액')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {filteredRows.map((r, i) => {
                        const amount = Number(r.amount_krw ?? r.amount ?? 0);
                        return (
                          <tr key={r.id || `st-${i}`} data-testid="statement-row">
                            <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-400">
                              {formatKstDate(r.paid_at || r.created_at, 'iso')}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs">{r.provider_payment_id || r.id || '-'}</td>
                            <td className="py-2.5 px-3">{getStatusText(r.status)}</td>
                            <td className="py-2.5 px-3 text-right font-semibold">{formatCurrency(amount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div data-testid="statement-total" className="bg-neutral-50 dark:bg-neutral-800/50 rounded-2xl p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('결제 건수')}</span>
                    <span className="font-semibold">{summary.totalCount}{t('건')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('공급가액')}</span>
                    <span className="font-semibold">{formatCurrency(summary.supplyKrw)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('부가가치세')}</span>
                    <span className="font-semibold">{formatCurrency(summary.vatKrw)}</span>
                  </div>
                  <div className="flex justify-between text-base font-black border-t border-neutral-200 dark:border-neutral-700 pt-2 text-blue-600 dark:text-blue-400">
                    <span>{t('합계')}</span>
                    <span>{formatCurrency(summary.totalKrw)}</span>
                  </div>
                </div>

                <p className="text-xs text-neutral-400">
                  {t('환불된 결제는 목록에만 표시하고 합계에서 뺍니다. 부분 환불은 결제 승인 금액 기준입니다.')}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
