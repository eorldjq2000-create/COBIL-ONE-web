import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { LotRow, RowError, canAddRow, newRow, sumQty, getLotErrorText } from './lotInputRows.logic';

export interface LotInputRowsProps {
  inboundQty: number;
  isFood: boolean;
  rows: LotRow[];
  unassigned: boolean;
  rowErrors: RowError[];
  sumError?: string;
  onRowsChange: (rows: LotRow[]) => void;
  onUnassignedChange: (v: boolean) => void;
}

export default function LotInputRows({
  inboundQty,
  isFood,
  rows,
  unassigned,
  rowErrors,
  sumError,
  onRowsChange,
  onUnassignedChange,
}: LotInputRowsProps) {
  const { t } = useLanguage();
  const currentSum = sumQty(rows);
  const isSumMatched = currentSum === inboundQty && !sumError;
  const allowAdd = canAddRow(rows, unassigned ? 'UNASSIGNED' : 'NORMAL');

  const updateRow = (index: number, patch: Partial<LotRow>) => {
    const next = [...rows];
    next[index] = { ...next[index], ...patch };
    onRowsChange(next);
  };

  const handleAddRow = () => {
    if (!allowAdd) return;
    const key = `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    onRowsChange([...rows, newRow(key)]);
  };

  const handleRemoveRow = (index: number) => {
    if (rows.length <= 1) return;
    onRowsChange(rows.filter((_, i) => i !== index));
  };

  return (
    <div className="mt-3 p-3.5 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/60 pb-2">
        <div className="flex items-center gap-2">
          <span className="font-bold text-xs text-slate-700 dark:text-slate-200">{t('lotIn_title')}</span>
          <span className="text-xs text-slate-400 font-mono">({inboundQty})</span>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={unassigned}
            onChange={(e) => onUnassignedChange(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            aria-label={t('lotIn_unassigned')}
          />
          <span>{t('lotIn_unassigned')}</span>
        </label>
      </div>
      {isFood && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400">{t('lotIn_unassigned_food')}</p>
      )}
      {!unassigned && (
        <div className="space-y-2">
          <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
            <div className="col-span-3">{t('lotIn_col_number')}</div>
            <div className="col-span-3">
              {t('lotIn_col_expiry')}
              {isFood && <span className="text-rose-500 ml-1">({t('lotIn_required')})</span>}
            </div>
            <div className="col-span-3">{t('lotIn_col_mfg')}</div>
            <div className="col-span-2">{t('lotIn_col_qty')}</div>
            <div className="col-span-1 text-center">{t('lotIn_remove_row')}</div>
          </div>
          {rows.map((row, idx) => {
            const numErr = rowErrors.find((e) => e.index === idx && e.field === 'lotNumber');
            const expErr = rowErrors.find((e) => e.index === idx && e.field === 'expiry');
            const mfgErr = rowErrors.find((e) => e.index === idx && e.field === 'mfg');
            const qtyErr = rowErrors.find((e) => e.index === idx && e.field === 'qty');
            return (
              <div key={row.key || idx} className="p-2 sm:p-0 bg-white dark:bg-slate-900 sm:bg-transparent sm:dark:bg-transparent rounded-lg border sm:border-0 border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    value={row.lotNumber}
                    onChange={(e) => updateRow(idx, { lotNumber: e.target.value })}
                    placeholder={t('lotIn_col_number')}
                    aria-label={t('lotIn_col_number')}
                    className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  {numErr && <span className="text-[10px] text-rose-500 block mt-0.5">{getLotErrorText(numErr.code, t)}</span>}
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="date"
                    value={row.expiry}
                    onChange={(e) => updateRow(idx, { expiry: e.target.value })}
                    aria-label={t('lotIn_col_expiry')}
                    className="w-full text-xs px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  {expErr && <span className="text-[10px] text-rose-500 block mt-0.5">{getLotErrorText(expErr.code, t)}</span>}
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="date"
                    value={row.mfg}
                    onChange={(e) => updateRow(idx, { mfg: e.target.value })}
                    aria-label={t('lotIn_col_mfg')}
                    className="w-full text-xs px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  {mfgErr && <span className="text-[10px] text-rose-500 block mt-0.5">{getLotErrorText(mfgErr.code, t)}</span>}
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    value={row.qty}
                    onChange={(e) => updateRow(idx, { qty: e.target.value })}
                    placeholder={t('lotIn_col_qty')}
                    aria-label={t('lotIn_col_qty')}
                    className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-right font-mono"
                  />
                  {qtyErr && <span className="text-[10px] text-rose-500 block mt-0.5">{getLotErrorText(qtyErr.code, t)}</span>}
                </div>
                <div className="sm:col-span-1 flex justify-end sm:justify-center">
                  <button
                    type="button"
                    disabled={rows.length <= 1}
                    onClick={() => handleRemoveRow(idx)}
                    aria-label={t('lotIn_remove_row')}
                    className="p-1.5 text-slate-400 hover:text-rose-500 disabled:opacity-30 disabled:hover:text-slate-400"
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
            {allowAdd ? (
              <button
                type="button"
                onClick={handleAddRow}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {t('lotIn_add_row')}
              </button>
            ) : <span />}
            <div className="text-xs font-medium">
              {isSumMatched ? (
                <span className="text-emerald-600 dark:text-emerald-400">
                  ✓ {t('lotIn_sum_ok')} ({currentSum}/{inboundQty})
                </span>
              ) : (
                <span className="text-rose-500">
                  {t('lotIn_sum_mismatch')} ({currentSum}/{inboundQty})
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
