'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { portalFetch } from '@/lib/portal/client/portalApi';
import type { PortalInvoiceSummaryView } from '@/lib/portal/client/types';
import { Receipt, Loader2 } from 'lucide-react';

function mapInvoiceRow(row: any): PortalInvoiceSummaryView {
  const supply = typeof row.supply_amount === 'number' ? row.supply_amount : Number(row.supply_amount_krw || 0);
  const tax = typeof row.tax_amount === 'number' ? row.tax_amount : Number(row.tax_amount_krw || 0);
  return {
    id: row.id,
    date: row.date || row.issue_date || '',
    supply_amount: supply,
    tax_amount: tax,
    total: typeof row.total === 'number' ? row.total : supply + tax,
    status: row.status === 'ISSUED' ? '발행완료' : (row.status || '발행완료'),
    app_no: row.app_no || row.approval_no || '',
  };
}

export default function PortalInvoicesPage() {
  const { t } = useLanguage();

  const [invoices, setInvoices] = useState<PortalInvoiceSummaryView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const loadInvoices = useCallback(async (cursor?: string) => {
    setLoading(true);
    try {
      const url = cursor ? `/api/v2/portal/invoices?cursor=${encodeURIComponent(cursor)}` : '/api/v2/portal/invoices';
      const res = await portalFetch<{ rows?: any[]; invoices?: any[]; next_cursor?: string }>(url);
      setInvoices((res.rows || res.invoices || []).map(mapInvoiceRow));
      setNextCursor(res.next_cursor);
    } catch {
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const handleNextPage = () => {
    if (!nextCursor) return;
    setCursorHistory((prev) => [...prev, nextCursor]);
    loadInvoices(nextCursor);
  };

  const handlePrevPage = () => {
    const history = [...cursorHistory];
    history.pop();
    const prevCursor = history[history.length - 1];
    setCursorHistory(history);
    loadInvoices(prevCursor);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('청구서 및 세금계산서')}</h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('발행된 전자세금계산서 목록을 확인하세요')}</p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center text-neutral-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : invoices.length === 0 ? (
          <div className="py-16 text-center text-xs text-neutral-400 space-y-2">
            <Receipt className="w-8 h-8 mx-auto text-neutral-300" />
            <p>{t('발행된 청구서가 없습니다.')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-800/60 font-semibold border-b border-neutral-200 dark:border-neutral-800">
                <tr>
                  <th className="py-3 px-4">{t('작성일자')}</th>
                  <th className="py-3 px-4">{t('승인번호')}</th>
                  <th className="py-3 px-4 text-right">{t('공급가액')}</th>
                  <th className="py-3 px-4 text-right">{t('세액')}</th>
                  <th className="py-3 px-4 text-right">{t('합계금액')}</th>
                  <th className="py-3 px-4 text-center">{t('상태')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {invoices.map((inv, idx) => (
                  <tr key={inv.id || idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                    <td className="py-3 px-4 font-medium text-neutral-900 dark:text-neutral-100">{inv.date}</td>
                    <td className="py-3 px-4 text-neutral-500 font-mono text-[11px]">{inv.app_no || '-'}</td>
                    <td className="py-3 px-4 text-right text-neutral-600 dark:text-neutral-300">
                      {Intl.NumberFormat('ko-KR').format(inv.supply_amount)} {t('원')}
                    </td>
                    <td className="py-3 px-4 text-right text-neutral-500">
                      {Intl.NumberFormat('ko-KR').format(inv.tax_amount)} {t('원')}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-neutral-900 dark:text-neutral-100">
                      {Intl.NumberFormat('ko-KR').format(inv.total)} {t('원')}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        {inv.status || t('발행완료')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={cursorHistory.length === 0 || loading}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 font-medium"
          >
            {t('이전')}
          </button>
          <span className="text-neutral-400">
            {t('페이지')} {cursorHistory.length + 1}
          </span>
          <button
            type="button"
            onClick={handleNextPage}
            disabled={!nextCursor || loading}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 font-medium"
          >
            {t('다음')}
          </button>
        </div>
      </div>
    </div>
  );
}
