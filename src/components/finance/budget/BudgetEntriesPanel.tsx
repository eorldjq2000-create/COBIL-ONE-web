"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { X, ArrowRight, CheckCheck, ExternalLink } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { PanelMode } from '@/hooks/useBudgetControl';
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface BudgetEntriesPanelProps {
  isOpen: boolean; onClose: () => void; mode: PanelMode; year: string;
  departmentId: string | null; deptName?: string | null; accountCode?: string | null;
  canWrite: boolean; departments: Array<{ id: string; name: string; branch: string | null }>;
  onAssign: (journalIds: string[], targetDeptId: string | null) => Promise<boolean>;
  onMarkReviewed: (journalIds: string[]) => Promise<boolean>;
}

export default function BudgetEntriesPanel({
  isOpen, onClose, mode, year, departmentId, deptName, accountCode,
  canWrite, departments, onAssign, onMarkReviewed,
}: BudgetEntriesPanelProps) {
  const { t, formatCurrency } = useLanguage();
  const [entries, setEntries] = useState<any[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetDept, setTargetDept] = useState<string>('UNASSIGNED');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchEntries = useCallback(async () => {
    if (!mode) return;
    setIsLoading(true);
    let url = `/api/v2/r/budget-commitments?year=${encodeURIComponent(year)}`;
    if (mode === 'UNASSIGNED') url += '&unassigned=1';
    else if (mode === 'POST_REVIEW') url += '&post_review=1';
    else if (mode === 'PENDING') url += '&pending=1';
    else if (mode === 'LINE_DETAIL') url += `&department_id=${encodeURIComponent(departmentId || 'COMMON')}`;

    try {
      const res = await v2AuthFetch(url);
      if (res.ok) {
        const json = await res.json();
        let list = json.rows || json.entries || [];
        if (accountCode) list = list.filter((e: any) => e.account_code === accountCode);
        setEntries(list); setTruncated(!!json.truncated);
      }
    } catch (err) {
      console.error('Entries load error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [mode, year, departmentId, accountCode]);

  useEffect(() => {
    if (isOpen) { setSelectedIds([]); fetchEntries(); }
  }, [isOpen, fetchEntries]);

  if (!isOpen || !mode) return null;

  const getPanelTitle = () => {
    if (mode === 'UNASSIGNED') return `${t('미배정')} · ${year}`;
    if (mode === 'POST_REVIEW') return `${t('간이지출 사후 검토')} · ${year}`;
    if (mode === 'PENDING') return `${t('대기(미확정 전표)')} · ${year}`;
    return `${deptName || t('부서')} · ${year}`;
  };

  const reasonLabel = (r?: string) => {
    if (r === 'NO_DEPARTMENT') return t('부서 없음');
    if (r === 'UNKNOWN_DEPARTMENT') return t('삭제된 부서');
    if (r === 'NO_BUDGET_FOR_YEAR') return t('예산 미편성');
    return null;
  };

  const ids = [...new Set(entries.map(e => e.journal_id))];
  const toggleSelectAll = () => setSelectedIds(selectedIds.length === ids.length ? [] : ids);
  const toggleSelect = (id: string) => setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);

  const handleAction = async (actionFn: () => Promise<boolean>) => {
    if (selectedIds.length === 0 || selectedIds.length > 100) return;
    setIsSubmitting(true);
    const ok = await actionFn();
    if (ok) { setSelectedIds([]); await fetchEntries(); }
    setIsSubmitting(false);
  };

  const selectedTotal = entries.filter(e => selectedIds.includes(e.journal_id)).reduce((s, e) => s + (e.amount || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/50 backdrop-blur-2xs">
      <div className="bg-white dark:bg-neutral-900 border-l border-neutral-200 dark:border-neutral-800 w-full max-w-2xl h-full shadow-2xl flex flex-col text-xs text-neutral-800 dark:text-neutral-100">
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <div>
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">{getPanelTitle()}</h3>
            <p className="text-[11px] text-neutral-500 font-medium mt-0.5">{entries.length}건 · {formatCurrency(entries.reduce((s, e) => s + (e.amount || 0), 0))}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {isLoading ? (
            <div className="py-20 text-center text-neutral-400">{t('불러오는 중...')}</div>
          ) : entries.length === 0 ? (
            <div className="py-20 text-center text-neutral-400">{t('해당하는 전표 내역이 없습니다.')}</div>
          ) : (
            <div className="overflow-x-auto"><table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-700 text-neutral-500 font-bold">
                  {canWrite && mode !== 'PENDING' && (
                    <th scope="col" className="p-2 w-8">
                      <input type="checkbox" checked={selectedIds.length === ids.length && ids.length > 0} onChange={toggleSelectAll} />
                    </th>
                  )}
                  <th scope="col" className="p-2">{t('증빙일')}</th>
                  <th scope="col" className="p-2">{t('적요/사유')}</th>
                  <th scope="col" className="p-2">{t('계정과목')}</th>
                  <th scope="col" className="p-2 text-right">{t('금액')}</th>
                  {mode === 'POST_REVIEW' && <th scope="col" className="p-2 text-center">{t('영수증')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                {entries.map((entry) => {
                  const isChecked = selectedIds.includes(entry.journal_id);
                  const reason = reasonLabel(entry.reason);
                  return (
                    <tr key={`${entry.journal_id}_${entry.account_code}`} className={`hover:bg-neutral-50/80 dark:hover:bg-neutral-800/50 ${isChecked ? 'bg-indigo-50/50 dark:bg-indigo-950/20' : ''}`}>
                      {canWrite && mode !== 'PENDING' && (
                        <td className="p-2"><input type="checkbox" checked={isChecked} onChange={() => toggleSelect(entry.journal_id)} /></td>
                      )}
                      <td className="p-2 font-mono text-[11px] text-neutral-500 whitespace-nowrap">{entry.date}</td>
                      <td className="p-2 font-sans font-medium text-neutral-900 dark:text-neutral-100">
                        <div>{entry.description || t('지출 전표')}</div>
                        {reason && <span className="inline-block mt-0.5 text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-sans">{reason}</span>}
                      </td>
                      <td className="p-2 font-sans text-neutral-600 dark:text-neutral-400 whitespace-nowrap">{entry.account_name} ({entry.account_code})</td>
                      <td className="p-2 text-right font-bold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">{formatCurrency(entry.amount)}</td>
                      {mode === 'POST_REVIEW' && (
                        <td className="p-2 text-center">
                          {entry.receipt_url ? (
                            <a href={entry.receipt_url} target="_blank" rel="noreferrer" className="inline-flex items-center text-indigo-600 dark:text-indigo-400 hover:underline">
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : '—'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
          {truncated && <p className="text-[11px] text-neutral-400 text-center pt-2">{t('최대 200행까지 표시됩니다 (기간·계정으로 좁혀 보세요)')}</p>}
        </div>

        {canWrite && mode !== 'PENDING' && (
          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/50 flex flex-wrap items-center justify-between gap-3">
            <span className="text-neutral-600 dark:text-neutral-400 font-medium">
              {t('선택')} <strong>{selectedIds.length}</strong>{t('건')} · <strong className="font-mono text-indigo-600 dark:text-indigo-400">{formatCurrency(selectedTotal)}</strong>
            </span>
            <div className="flex items-center gap-2">
              <select value={targetDept} onChange={(e) => setTargetDept(e.target.value)} className="px-3 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 rounded-xl font-sans">
                <option value="UNASSIGNED">{t('미배정으로')}</option>
                <option value="COMMON">{t('전사 공통')}</option>
                {departments.filter(d => d.id !== 'COMMON').map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <button type="button" onClick={() => handleAction(() => onAssign(selectedIds, targetDept === 'UNASSIGNED' ? null : targetDept))} disabled={selectedIds.length === 0 || selectedIds.length > 100 || isSubmitting} className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl disabled:opacity-40 flex items-center gap-1">
                <ArrowRight className="w-3.5 h-3.5" /> {t('옮기기')}
              </button>
              {mode === 'POST_REVIEW' && (
                <button type="button" onClick={() => handleAction(() => onMarkReviewed(selectedIds))} disabled={selectedIds.length === 0 || selectedIds.length > 100 || isSubmitting} className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl disabled:opacity-40 flex items-center gap-1">
                  <CheckCheck className="w-3.5 h-3.5" /> {t('검토 완료')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
