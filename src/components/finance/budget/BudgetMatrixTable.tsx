"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BudgetSummaryData, BudgetLineInfo } from '@/hooks/useBudgetControl';
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';

interface BudgetMatrixTableProps {
  data: BudgetSummaryData;
  month: string;
  onSelectCell?: (deptId: string | null, deptName: string, accountCode?: string) => void;
}

export default function BudgetMatrixTable({ data, month, onSelectCell }: BudgetMatrixTableProps) {
  const { t, formatCurrency } = useLanguage();
  const monthNum = Number(month.slice(5));

  const all8xx = ACCOUNT_CHART.filter(a => a.category === '비용' && a.code.startsWith('8'));
  const ctrlSet = new Set(data.controlled_accounts || []);
  const controlledAccounts = all8xx.filter(a => ctrlSet.has(a.code));
  const excludedAccounts = all8xx.filter(a => !ctrlSet.has(a.code));

  const getCellData = (line: BudgetLineInfo, code: string) => line.accounts.find(a => a.code === code);

  const getUnassignedAcctAmount = (code: string) => {
    if (!data.unassigned) return 0;
    return 0; // Unassigned per-account detail comes from unassigned lines when available
  };

  const calcRowTotal = (code: string) => {
    return data.lines.reduce((sum, line) => {
      const cell = getCellData(line, code);
      return sum + (cell ? cell.actual : 0);
    }, 0);
  };

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 shadow-xs overflow-hidden">
      <div className="p-4 border-b border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between">
        <h3 className="font-bold text-sm text-neutral-900 dark:text-neutral-100">
          {t('부서 × 계정 실적')} ({data.year})
        </h3>
        <span className="text-[11px] text-neutral-400">
          {t('셀 클릭 시 해당 부서 전표 목록으로 이동합니다')}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 font-bold">
              <th scope="col" className="p-3 sticky left-0 bg-neutral-50 dark:bg-neutral-800/90 z-10 min-w-[140px] shadow-xs">
                {t('계정')}
              </th>
              {data.lines.map((line) => (
                <th key={line.id} scope="col" className="p-3 min-w-[130px] text-right">
                  <button
                    type="button"
                    onClick={() => onSelectCell?.(line.dept_id, line.department)}
                    className="hover:underline text-indigo-600 dark:text-indigo-400 font-bold"
                  >
                    {line.department}
                  </button>
                </th>
              ))}
              {data.unassigned && (
                <th scope="col" className="p-3 min-w-[110px] text-right text-amber-600 dark:text-amber-400">
                  <button
                    type="button"
                    onClick={() => onSelectCell?.(null, t('미배정'))}
                    className="hover:underline"
                  >
                    {t('미배정')}
                  </button>
                </th>
              )}
              <th scope="col" className="p-3 min-w-[120px] text-right font-extrabold text-neutral-800 dark:text-neutral-200">
                {t('합계')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60 font-mono">
            {/* 1. 통제 계정 그룹 */}
            {controlledAccounts.map((acct) => {
              const rowTot = calcRowTotal(acct.code);
              return (
                <tr key={acct.code} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40">
                  <td className="p-3 font-sans font-medium text-neutral-800 dark:text-neutral-200 sticky left-0 bg-white dark:bg-neutral-900 z-10 shadow-xs">
                    <span className="font-mono text-neutral-400 mr-1.5">{acct.code}</span>
                    {acct.name}
                  </td>
                  {data.lines.map((line) => {
                    const cell = getCellData(line, acct.code);
                    const act = cell?.actual || 0;
                    const lim = cell?.limit;
                    return (
                      <td
                        key={line.id}
                        onClick={() => onSelectCell?.(line.dept_id, line.department, acct.code)}
                        className="p-3 text-right cursor-pointer hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20"
                      >
                        <div>{act > 0 ? formatCurrency(act) : '—'}</div>
                        {lim && lim.amount > 0 && (
                          <div className={`text-[10px] font-sans pt-0.5 ${
                            lim.level === 'BLOCK' || lim.level === 'WARN' ? 'text-rose-500 font-bold' : lim.level === 'NOTIFY' ? 'text-amber-500' : 'text-neutral-400'
                          }`}>
                            {lim.period === 'MONTH' ? `${monthNum}월` : t('연')} {formatCurrency(lim.used)}/{formatCurrency(lim.amount)} ({lim.rate}%)
                          </div>
                        )}
                      </td>
                    );
                  })}
                  {data.unassigned && (
                    <td className="p-3 text-right text-neutral-400">
                      {getUnassignedAcctAmount(acct.code) > 0 ? formatCurrency(getUnassignedAcctAmount(acct.code)) : '—'}
                    </td>
                  )}
                  <td className="p-3 text-right font-bold text-neutral-900 dark:text-neutral-100">
                    {rowTot > 0 ? formatCurrency(rowTot) : '—'}
                  </td>
                </tr>
              );
            })}

            {/* 2. 제외 계정 헤더 & 항목 */}
            {excludedAccounts.length > 0 && (
              <tr className="bg-neutral-100/60 dark:bg-neutral-800/40 text-neutral-500 font-sans">
                <td colSpan={data.lines.length + (data.unassigned ? 3 : 2)} className="p-2 text-[11px] font-bold">
                  {t('─ 제외 계정(집행률 미포함, 회색) ─')}
                </td>
              </tr>
            )}
            {excludedAccounts.map((acct) => {
              const rowTot = calcRowTotal(acct.code);
              return (
                <tr key={acct.code} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40 text-neutral-400 dark:text-neutral-500">
                  <td className="p-2.5 font-sans font-medium sticky left-0 bg-white dark:bg-neutral-900 z-10 shadow-xs">
                    <span className="font-mono text-neutral-400 mr-1.5">{acct.code}</span>
                    {acct.name}
                  </td>
                  {data.lines.map((line) => {
                    const cell = getCellData(line, acct.code);
                    const act = cell?.actual || 0;
                    return (
                      <td key={line.id} className="p-2.5 text-right">
                        {act > 0 ? formatCurrency(act) : '—'}
                      </td>
                    );
                  })}
                  {data.unassigned && (
                    <td className="p-2.5 text-right">
                      {getUnassignedAcctAmount(acct.code) > 0 ? formatCurrency(getUnassignedAcctAmount(acct.code)) : '—'}
                    </td>
                  )}
                  <td className="p-2.5 text-right font-bold text-neutral-500 dark:text-neutral-400">
                    {rowTot > 0 ? formatCurrency(rowTot) : '—'}
                  </td>
                </tr>
              );
            })}

            {/* 3. 합계 (예산 계정) */}
            <tr className="bg-neutral-50 dark:bg-neutral-800/70 font-bold border-t-2 border-neutral-300 dark:border-neutral-700">
              <td className="p-3 font-sans text-neutral-900 dark:text-white sticky left-0 bg-neutral-50 dark:bg-neutral-800 z-10 shadow-xs">
                {t('합계(예산 계정)')}
              </td>
              {data.lines.map((line) => (
                <td key={line.id} className="p-3 text-right text-indigo-600 dark:text-indigo-400">
                  {formatCurrency(line.actual)}
                </td>
              ))}
              {data.unassigned && (
                <td className="p-3 text-right text-amber-600 dark:text-amber-400">
                  {formatCurrency(data.unassigned.amount)}
                </td>
              )}
              <td className="p-3 text-right text-neutral-900 dark:text-white">
                {formatCurrency(data.totals.actual)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
