"use client";

import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { TaxInvoice } from '@/hooks/useTaxFinance';
import AmendedTaxInvoiceGuide from '@/components/finance/AmendedTaxInvoiceGuide';

interface VatInvoicesTableProps {
  taxInvoices: TaxInvoice[];
  loading: boolean;
}

export function VatInvoicesTable({ taxInvoices, loading }: VatInvoicesTableProps) {
  const { t, formatCurrency } = useLanguage();
  const [guideInvoice, setGuideInvoice] = useState<TaxInvoice | null>(null);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
      <h2 className="text-base font-bold text-neutral-900 dark:text-white">
        {t('세금계산서 대장 목록')} ({taxInvoices.length})
      </h2>
      {loading ? (
        <div className="h-16 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
      ) : taxInvoices.length === 0 ? (
        <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
          <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
          <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">
            {t('등록된 세금계산서 내역이 없습니다.')}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                <th className="py-2.5 px-3">{t('발행/등록일')}</th>
                <th className="py-2.5 px-3">{t('승인번호')}</th>
                <th className="py-2.5 px-3">{t('구분')}</th>
                <th className="py-2.5 px-3">{t('거래처명')}</th>
                <th className="py-2.5 px-3 text-right">{t('공급가액')}</th>
                <th className="py-2.5 px-3 text-right">{t('세액(10%)')}</th>
                <th className="py-2.5 px-3 text-center">{t('수정 안내')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
              {taxInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                  <td className="py-3 px-3 text-neutral-500">{inv.date || '-'}</td>
                  <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{inv.app_no || inv.id}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-black ${
                        inv.type === '매출' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                      }`}
                    >
                      {inv.type || '매입'}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-bold">{inv.client}</td>
                  <td className="py-3 px-3 text-right">{formatCurrency(inv.supply_amount || 0)}</td>
                  <td className="py-3 px-3 text-right font-bold text-blue-600">{formatCurrency(inv.tax_amount || 0)}</td>
                  <td className="py-3 px-3 text-center">
                    {inv.type === '매출' && (
                      <button
                        type="button"
                        onClick={() => setGuideInvoice(inv)}
                        className="px-2 py-1 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs"
                      >
                        {t('수정 안내')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {guideInvoice && (
        <AmendedTaxInvoiceGuide
          isOpen={Boolean(guideInvoice)}
          initialReason="RETURN"
          initialOriginalWriteDate={guideInvoice.date || undefined}
          initialSupplyDelta={guideInvoice.supply_amount || 0}
          onClose={() => setGuideInvoice(null)}
        />
      )}
    </div>
  );
}
