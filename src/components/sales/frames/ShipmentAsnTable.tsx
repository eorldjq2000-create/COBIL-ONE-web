'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDate } from '@/lib/kst';
import { getRouteLocale } from '@/utils/locale';
import AsnPreviewModal from '@/components/SCM/edi/AsnPreviewModal';
import {
  asnCellLabel,
  type ShipmentAsnRow,
} from './shipmentAsnRows.logic';

interface ShipmentAsnTableProps {
  rows: ShipmentAsnRow[];
  loading: boolean;
  error: string | null;
  onSent: () => void;
}

export default function ShipmentAsnTable({
  rows,
  loading,
  error,
  onSent,
}: ShipmentAsnTableProps) {
  const { t, lang } = useLanguage();
  const [selectedRow, setSelectedRow] = useState<ShipmentAsnRow | null>(null);
  const routeLocale = getRouteLocale(lang);

  const renderAsnCell = (row: ShipmentAsnRow) => {
    const { asn } = row;
    if (asn.kind === 'SEND' || asn.kind === 'RESUME_PORTAL') {
      return (
        <button
          type="button"
          onClick={() => setSelectedRow(row)}
          className="min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white transition"
        >
          {asnCellLabel(asn, t)}
        </button>
      );
    }
    if (asn.kind === 'FAILED') {
      return (
        <Link
          href={`/${routeLocale}/orders/edi`}
          className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center"
        >
          {asnCellLabel(asn, t)} ›
        </Link>
      );
    }
    if (asn.kind === 'SENT') {
      const atStr = asn.at ? ` · ${formatKstDate(asn.at).slice(5)}` : '';
      return (
        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          {asnCellLabel(asn, t)}{atStr}
        </span>
      );
    }
    if (asn.kind === 'SENDING' || asn.kind === 'PARTNER_SETUP' || asn.kind === 'PARTNER_PAUSED') {
      return <span className="text-xs text-slate-500 dark:text-neutral-400">{asnCellLabel(asn, t)}</span>;
    }
    return <span className="text-xs text-slate-400">—</span>;
  };

  if (error) {
    return (
      <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{t('출하 목록을 불러오지 못했습니다')}</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 p-6 space-y-3">
        <div className="h-4 bg-slate-200 dark:bg-neutral-700 rounded animate-pulse w-full" />
        <div className="h-4 bg-slate-200 dark:bg-neutral-700 rounded animate-pulse w-5/6" />
        <div className="h-4 bg-slate-200 dark:bg-neutral-700 rounded animate-pulse w-4/6" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="p-8 text-center bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 text-slate-400 text-sm">
        {t('최근 출하 완료 이력이 없습니다')}
      </div>
    );
  }

  return (
    <>
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-slate-200 dark:border-neutral-700 overflow-hidden">
        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 dark:bg-neutral-900/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-700">
              <tr>
                <th className="p-4">{t('출하번호')}</th>
                <th className="p-4">{t('거래처')}</th>
                <th className="p-4">{t('송장')}</th>
                <th className="p-4">{t('출하일')}</th>
                <th className="p-4">{t('ASN')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-neutral-700">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-neutral-750">
                  <td className="p-4 font-medium text-slate-800 dark:text-white font-mono text-xs">{row.shipment_no}</td>
                  <td className="p-4 text-slate-600 dark:text-neutral-400">{row.client_name}</td>
                  <td className="p-4 text-slate-500 font-mono text-xs">{row.tracking_number || '—'}</td>
                  <td className="p-4 text-slate-500 text-xs">
                    {row.shipped_at_ms ? formatKstDate(row.shipped_at_ms) : '—'}
                  </td>
                  <td className="p-4">{renderAsnCell(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-neutral-700">
          {rows.map((row) => (
            <div key={row.id} className="p-4 space-y-2">
              <div className="flex justify-between items-start">
                <span className="font-mono text-xs font-bold text-slate-800 dark:text-white">{row.shipment_no}</span>
                <div>{renderAsnCell(row)}</div>
              </div>
              <div className="text-xs text-slate-600 dark:text-neutral-300 font-medium">{row.client_name}</div>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>{t('송장')}: {row.tracking_number || '—'}</span>
                <span>{row.shipped_at_ms ? formatKstDate(row.shipped_at_ms) : '—'}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <AsnPreviewModal
        row={selectedRow}
        open={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        onFinished={onSent}
      />
    </>
  );
}
