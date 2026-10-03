"use client";
import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BookOpen, AlertCircle, ChevronDown, Sparkles, Check, Undo2 } from 'lucide-react';
import type { LedgerDetailItem } from '@/services/finance/ledgerQuery';

interface LedgerDetailTableProps {
  clientName: string;
  openingBalance: number;
  unappliedCredit?: number;
  items: LedgerDetailItem[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onOpenSuggest?: () => void;
  onOpenVoid?: () => void;
  onManualAllocate?: (dId: string, cId: string, amt: number) => Promise<void>;
}
export function LedgerDetailTable(p: LedgerDetailTableProps) {
  const { t, formatCurrency } = useLanguage();
  const [selDebitId, setSelDebitId] = useState<string | null>(null);
  const [selCreditId, setSelCreditId] = useState<string | null>(null);
  const [allocating, setAllocating] = useState(false);

  const selDebit = p.items.find(i => i.id === selDebitId);
  const selCredit = p.items.find(i => i.id === selCreditId);
  const maxAlloc = selDebit && selCredit ? Math.min(selDebit.remaining, selCredit.remaining) : 0;

  const handleRowClick = (row: LedgerDetailItem) => {
    if (row.remaining <= 0) return;
    if (row.amount > 0) setSelDebitId(prev => (prev === row.id ? null : row.id));
    else setSelCreditId(prev => (prev === row.id ? null : row.id));
  };

  const handleManualConfirm = async () => {
    if (!selDebitId || !selCreditId || maxAlloc <= 0 || !p.onManualAllocate) return;
    setAllocating(true);
    try {
      await p.onManualAllocate(selDebitId, selCreditId, maxAlloc);
      setSelDebitId(null);
      setSelCreditId(null);
    } finally { setAllocating(false); }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-indigo-500" />
          <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
            {p.clientName ? `${p.clientName} ${t('원장 상세 내역')}` : t('거래처를 선택해주세요')}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {p.clientName && p.onOpenSuggest && (
            <button
              type="button"
              onClick={p.onOpenSuggest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t('FIFO 제안 적용')}
            </button>
          )}
          {p.clientName && p.onOpenVoid && (
            <button
              type="button"
              onClick={p.onOpenVoid}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-neutral-600 hover:bg-neutral-100 rounded-xl"
            >
              <Undo2 className="w-3.5 h-3.5" />
              {t('반제 해제')}
            </button>
          )}
          {p.clientName && (
            <div className="text-xs font-mono bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-xl flex items-center gap-2">
              <span className="text-neutral-500 font-sans">{t('기초 잔액')}:</span>
              <span className="font-bold text-neutral-900 dark:text-white">{formatCurrency(p.openingBalance)}</span>
            </div>
          )}
        </div>
      </div>

      {p.clientName && (p.unappliedCredit || 0) > 0 && (
        <div className="flex items-center justify-between p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 rounded-xl text-xs">
          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{t('미반제 수금/지급 잔액이 있습니다:')} <strong>{formatCurrency(p.unappliedCredit || 0)}</strong></span>
          </div>
          {p.onOpenSuggest && (
            <button type="button" onClick={p.onOpenSuggest} className="text-xs font-bold text-emerald-700 underline ml-2">
              {t('지금 제안 적용')}
            </button>
          )}
        </div>
      )}

      {selDebit && selCredit && (
        <div className="flex items-center justify-between p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 rounded-xl text-xs">
          <div className="font-mono text-neutral-800 dark:text-neutral-200">
            {t('선택 반제')}: <span className="font-bold text-blue-600">{selDebit.id}</span> ↔ <span className="font-bold text-emerald-600">{selCredit.id}</span>
            <span className="ml-2 font-black">({formatCurrency(maxAlloc)})</span>
          </div>
          <button
            type="button"
            disabled={allocating || maxAlloc <= 0}
            onClick={handleManualConfirm}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700"
          >
            <Check className="w-3.5 h-3.5" />
            {allocating ? t('처리 중...') : t('반제 확정')}
          </button>
        </div>
      )}

      {p.loading ? (
        <div className="space-y-2 py-4">
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
        </div>
      ) : !p.clientName ? (
        <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed text-xs text-neutral-500">
          <BookOpen className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
          {t('상세 거래 내역을 확인할 거래처를 위 목록에서 선택하세요.')}
        </div>
      ) : p.items.length === 0 ? (
        <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed text-xs text-neutral-500">
          <AlertCircle className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
          {t('해당 거래처의 원장 거래 내역이 없습니다.')}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white dark:bg-neutral-900 border-b dark:border-neutral-800">
                <tr className="text-neutral-400 font-extrabold uppercase">
                  <th className="py-2.5 px-3 text-center">{t('거래일자')}</th>
                  <th className="py-2.5 px-3">{t('구분 / 유형')}</th>
                  <th className="py-2.5 px-3">{t('적요')}</th>
                  <th className="py-2.5 px-3 text-right">{t('거래 금액')}</th>
                  <th className="py-2.5 px-3 text-right">{t('미반제 잔액')}</th>
                  <th className="py-2.5 px-3 text-right">{t('누적 잔액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                {p.items.map(row => {
                  const isPositive = row.amount > 0;
                  const isSelected = row.id === selDebitId || row.id === selCreditId;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => handleRowClick(row)}
                      className={`transition ${row.remaining > 0 ? 'cursor-pointer hover:bg-neutral-50' : 'opacity-70'} ${
                        isSelected ? 'bg-blue-50/90 dark:bg-blue-950/50 font-bold' : ''
                      }`}
                    >
                      <td className="py-3 px-3 text-center text-neutral-600 dark:text-neutral-300">{row.occurred_at || '-'}</td>
                      <td className="py-3 px-3 font-bold font-sans">
                        <span className={`px-2 py-0.5 rounded-lg text-[11px] ${
                          isPositive ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {row.type}{row.ref_type ? ` (${row.ref_type})` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-neutral-700 dark:text-neutral-300 font-sans max-w-[180px] truncate">{row.memo || '-'}</td>
                      <td className={`py-3 px-3 text-right font-bold ${isPositive ? 'text-blue-600' : 'text-emerald-600'}`}>
                        {isPositive ? `+${formatCurrency(row.amount)}` : formatCurrency(row.amount)}
                      </td>
                      <td className={`py-3 px-3 text-right ${row.remaining > 0 ? 'font-bold text-rose-600' : 'text-neutral-400'}`}>
                        {formatCurrency(row.remaining)}
                      </td>
                      <td className="py-3 px-3 text-right font-black text-neutral-900 dark:text-white">
                        {formatCurrency(row.cumulative_balance)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {p.hasMore && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={p.onLoadMore}
                disabled={p.loadingMore}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-neutral-700 bg-neutral-100 rounded-xl"
              >
                <ChevronDown className="w-4 h-4" />
                {p.loadingMore ? t('불러오는 중...') : t('더 보기')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
