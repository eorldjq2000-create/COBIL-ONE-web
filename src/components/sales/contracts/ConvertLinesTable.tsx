'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { type PreviewLine } from './convertModal.logic';

interface ConvertLinesTableProps {
  lines?: PreviewLine[] | null;
  resolutions: Record<string, boolean | 'SHORTEN'>;
  onToggleResolution: (lineNo: number, checked: boolean) => void;
  loading: boolean;
  validTo: string;
}

const formatPrice = (n: number): string => new Intl.NumberFormat('ko-KR').format(n);

function interpolate(str: string, vars: Record<string, string | number>): string {
  let s = str;
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

function getReasonText(t: (k: string) => string, code?: string): string {
  switch (code) {
    case 'ITEM_NOT_REGISTERED': return t('contract.convert.reason.ITEM_NOT_REGISTERED');
    case 'DUPLICATE_ITEM': return t('contract.convert.reason.DUPLICATE_ITEM');
    case 'NON_POSITIVE_PRICE': return t('contract.convert.reason.NON_POSITIVE_PRICE');
    case 'PRICE_OUT_OF_RANGE': return t('contract.convert.reason.PRICE_OUT_OF_RANGE');
    case 'OVERLAP_STARTED_SAME_DAY': return t('contract.convert.reason.OVERLAP_STARTED_SAME_DAY');
    case 'OVERLAP_MULTI': return t('contract.convert.reason.OVERLAP_MULTI');
    case 'OVERLAP_NOT_BEFORE': return t('contract.convert.reason.OVERLAP_NOT_BEFORE');
    case 'OVERLAP_CONTRACT': return t('contract.convert.reason.OVERLAP_CONTRACT');
    case 'OVERLAP_SHORTENABLE': return t('contract.convert.reason.OVERLAP_SHORTENABLE');
    case 'PERIODS_LIMIT': return t('contract.convert.reason.PERIODS_LIMIT');
    default: return t('contract.convert.reason.UNKNOWN');
  }
}

export default function ConvertLinesTable({ lines, resolutions, onToggleResolution, loading, validTo }: ConvertLinesTableProps) {
  const { t } = useLanguage();

  if (!validTo || !validTo.trim()) {
    return (
      <div className="p-8 text-center text-xs text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-700">
        {t('contract.convert.hint_valid_to')}
      </div>
    );
  }

  if (loading && (!lines || lines.length === 0)) {
    return (
      <div className="space-y-3 p-4 bg-neutral-50 dark:bg-neutral-800/30 rounded-2xl">
        <div className="flex items-center justify-center gap-2 text-xs text-neutral-500 py-4">
          <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span>{t('contract.convert.loading_preview')}</span>
        </div>
        {[1, 2, 3].map((idx) => <div key={idx} className="h-10 bg-neutral-200 dark:bg-neutral-700/50 rounded-xl animate-pulse" />)}
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="hidden md:block overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-100 dark:bg-neutral-800/70 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 font-semibold">
            <tr>
              <th className="p-3 w-12 text-center">{t('contract.convert.table.no')}</th>
              <th className="p-3">{t('contract.convert.table.item')}</th>
              <th className="p-3 text-right">{t('contract.convert.table.quote_price')}</th>
              <th className="p-3 text-right">{t('contract.convert.table.contract_price')}</th>
              <th className="p-3 text-center w-28">{t('contract.convert.table.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {lines?.map((line) => {
              const isChecked = Boolean(resolutions[String(line.line_no)]);
              return (
                <React.Fragment key={line.line_no}>
                  <tr className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/20">
                    <td className="p-3 text-center font-mono text-neutral-400">{line.line_no}</td>
                    <td className="p-3 font-medium">
                      <span>{line.item_name}</span>
                      {line.spec && <span className="text-neutral-400 ml-1.5 font-normal">/ {line.spec}</span>}
                    </td>
                    <td className="p-3 text-right font-mono text-neutral-500">{formatPrice(line.quote_unit_price)}{t('contract.convert.currency_unit')}</td>
                    <td className="p-3 text-right font-mono font-bold text-neutral-900 dark:text-neutral-100">
                      {formatPrice(line.unit_price)}{t('contract.convert.currency_unit')}
                      {line.rounded && <span className="text-neutral-400 font-normal ml-1 text-[11px]">{t('contract.convert.table.rounded')}</span>}
                    </td>
                    <td className="p-3 text-center">
                      {line.status === 'OK' && <span className="text-emerald-600 font-bold">✓</span>}
                      {line.status === 'NEEDS_CHOICE' && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400">{t('contract.convert.badge.overlap')}</span>}
                      {line.status === 'BLOCKED' && <span className="text-rose-600 font-bold text-xs" title={getReasonText(t, line.reason_code)}>✕</span>}
                    </td>
                  </tr>
                  {(line.overlap || line.status === 'BLOCKED') && (
                    <tr className="bg-neutral-50/60 dark:bg-neutral-800/30">
                      <td colSpan={5} className="p-3 pt-0 pl-12 text-xs">
                        {line.status === 'BLOCKED' && <div className="text-rose-600 dark:text-rose-400 py-1 font-medium">✕ {getReasonText(t, line.reason_code)}</div>}
                        {line.overlap && (
                          <div className="space-y-1 py-1">
                            <label className="flex items-center gap-2 cursor-pointer font-medium text-neutral-700 dark:text-neutral-300">
                              <input type="checkbox" checked={isChecked} onChange={(e) => onToggleResolution(line.line_no, e.target.checked)} className="w-4 h-4 rounded text-blue-600" />
                              <span>{interpolate(t('contract.convert.overlap_shorten_label'), { price: formatPrice(line.overlap.unit_price), valid_from: line.overlap.valid_from, valid_to: line.overlap.valid_to || t('contract.convert.unlimited'), shorten_to: line.overlap.shorten_to })}</span>
                            </label>
                            <div className="text-neutral-400 pl-6 text-[11px]">{interpolate(t('contract.convert.resume_previous_note'), { price: formatPrice(line.overlap.unit_price) })}</div>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="block md:hidden space-y-3">
        {lines?.map((line) => {
          const isChecked = Boolean(resolutions[String(line.line_no)]);
          return (
            <div key={line.line_no} className="p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-xs space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-xs text-neutral-900 dark:text-neutral-100">
                  <span className="text-neutral-400 mr-1.5 font-mono">#{line.line_no}</span>
                  <span>{line.item_name}</span>
                  {line.spec && <span className="text-neutral-400 ml-1 font-normal text-[11px]">/ {line.spec}</span>}
                </div>
                {line.status === 'OK' && <span className="text-emerald-600 font-bold text-xs">✓</span>}
                {line.status === 'NEEDS_CHOICE' && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">{t('contract.convert.badge.overlap')}</span>}
                {line.status === 'BLOCKED' && <span className="text-rose-600 font-bold text-xs">✕</span>}
              </div>
              <div className="text-xs flex items-center justify-between text-neutral-600 dark:text-neutral-400">
                <span>{t('contract.convert.table.quote_price')}: {formatPrice(line.quote_unit_price)}{t('contract.convert.currency_unit')}</span>
                <span className="font-bold text-neutral-900 dark:text-neutral-100">→ {formatPrice(line.unit_price)}{t('contract.convert.currency_unit')}{line.rounded && <span className="text-neutral-400 font-normal ml-0.5 text-[10px]">{t('contract.convert.table.rounded')}</span>}</span>
              </div>
              {line.status === 'BLOCKED' && <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">✕ {getReasonText(t, line.reason_code)}</div>}
              {line.overlap && (
                <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-1">
                  <label className="flex items-start gap-2 text-xs cursor-pointer font-medium">
                    <input type="checkbox" checked={isChecked} onChange={(e) => onToggleResolution(line.line_no, e.target.checked)} className="mt-0.5 w-4 h-4 rounded text-blue-600" />
                    <span>{interpolate(t('contract.convert.overlap_shorten_label'), { price: formatPrice(line.overlap.unit_price), valid_from: line.overlap.valid_from, valid_to: line.overlap.valid_to || t('contract.convert.unlimited'), shorten_to: line.overlap.shorten_to })}</span>
                  </label>
                  <div className="text-neutral-400 pl-6 text-[10px]">{interpolate(t('contract.convert.resume_previous_note'), { price: formatPrice(line.overlap.unit_price) })}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
