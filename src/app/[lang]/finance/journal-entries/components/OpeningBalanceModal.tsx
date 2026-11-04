'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, Plus, Trash2, AlertCircle, Coins, Loader2 } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useOpeningBalance, fmt } from '@/hooks/finance/useOpeningBalance';
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';

interface OpeningBalanceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const BS_ACCOUNTS = ACCOUNT_CHART.filter((a) => ['자산', '부채', '자본'].includes(a.category));

export function OpeningBalanceModal({ isOpen, onClose }: OpeningBalanceModalProps) {
  const { t } = useLanguage();
  const {
    baseDate, setBaseDate, lines, existingOpening, loading, submitting, error,
    totalDebit, totalCredit, balancingAmount, ackBalancing, setAckBalancing,
    addLine, removeLine, updateLine, submitOpeningBalance,
  } = useOpeningBalance(isOpen);

  const [selectedCode, setSelectedCode] = useState<string>('');

  if (!isOpen) return null;

  const handleAdd = () => {
    if (!selectedCode) return;
    const account = ACCOUNT_CHART.find((a) => a.code === selectedCode);
    if (account) {
      addLine(account.code, account.name);
      setSelectedCode('');
    }
  };

  const handleSave = async () => {
    if (!window.confirm(t('기초잔액을 저장하시겠습니까?'))) return;
    await submitOpeningBalance();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-xl w-full max-w-2xl p-6 relative max-h-[90vh] flex flex-col">
          <button type="button" onClick={onClose} className="absolute top-4 right-4 p-1 text-neutral-400 hover:text-neutral-600">
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 mb-1">
            <Coins className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('기초잔액 이관')}</h2>
          </div>
          <p className="text-xs text-neutral-500 mb-4">{t('회계 시작 시점의 계정별 잔액을 등록합니다.')}</p>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            </div>
          ) : existingOpening ? (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg space-y-2 text-sm">
              <div className="font-semibold text-amber-800 dark:text-amber-300">{t('이미 등록된 기초잔액이 있습니다.')}</div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">{t('다시 등록하려면 기존 기초 전표를 역분개하세요.')}</p>
              <div className="pt-2 text-xs border-t border-amber-200 dark:border-amber-800 grid grid-cols-2 gap-2">
                <div><span className="text-neutral-500">{t('전표 ID')}: </span><span className="font-mono">{existingOpening.id}</span></div>
                <div><span className="text-neutral-500">{t('기준일자')}: </span><span>{existingOpening.date}</span></div>
                <div><span className="text-neutral-500">{t('합계금액')}: </span><span>{fmt(Number(existingOpening.total_amount || 0))} {t('원')}</span></div>
                <div><span className="text-neutral-500">{t('적요')}: </span><span>{existingOpening.description}</span></div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 flex-1 overflow-y-auto pr-1">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">{t('기준일자 (회계 시작 전날)')}</label>
                <input
                  type="date"
                  value={baseDate}
                  onChange={(e) => setBaseDate(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm"
                />
              </div>

              <div className="flex gap-2 items-center">
                <select
                  value={selectedCode}
                  onChange={(e) => setSelectedCode(e.target.value)}
                  className="flex-1 px-3 py-2 border rounded-lg border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm"
                >
                  <option value="">{t('계정과목을 선택하세요')}</option>
                  {BS_ACCOUNTS.map((acc) => (
                    <option key={acc.code} value={acc.code}>[{acc.code}] {acc.name} ({acc.category})</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={!selectedCode}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-4 h-4" />{t('계정 추가')}
                </button>
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto">
                {lines.map((row, idx) => (
                  <div key={`${row.account_code}_${idx}`} className="p-2 border rounded-lg border-neutral-200 dark:border-neutral-800 flex items-center gap-2 text-xs">
                    <span className="w-32 font-medium truncate shrink-0">[{row.account_code}] {row.account_name}</span>
                    <input
                      type="number" min={0} value={row.debit || ''} placeholder={t('차변')}
                      onChange={(e) => updateLine(idx, 'debit', e.target.value)}
                      className="w-24 px-2 py-1 border rounded border-neutral-300 dark:border-neutral-700 text-right bg-white dark:bg-neutral-800"
                    />
                    <input
                      type="number" min={0} value={row.credit || ''} placeholder={t('대변')}
                      onChange={(e) => updateLine(idx, 'credit', e.target.value)}
                      className="w-24 px-2 py-1 border rounded border-neutral-300 dark:border-neutral-700 text-right bg-white dark:bg-neutral-800"
                    />
                    <input
                      type="text" value={row.memo || ''} placeholder={t('적요 (선택)')}
                      onChange={(e) => updateLine(idx, 'memo', e.target.value)}
                      className="flex-1 px-2 py-1 border rounded border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                    />
                    <button type="button" onClick={() => removeLine(idx)} className="p-1 text-red-500 hover:text-red-700">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg text-xs space-y-1 border border-neutral-200 dark:border-neutral-700">
                <div className="flex justify-between">
                  <span className="text-neutral-500">{t('차변 합계')}:</span>
                  <span className="font-mono font-semibold">{fmt(totalDebit)} {t('원')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">{t('대변 합계')}:</span>
                  <span className="font-mono font-semibold">{fmt(totalCredit)} {t('원')}</span>
                </div>
                {balancingAmount > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-neutral-200 dark:border-neutral-700">
                    <div className="flex justify-between text-indigo-600 dark:text-indigo-400 font-medium">
                      <span>{t('차액')}: {fmt(balancingAmount)} {t('원')}</span>
                      <span>{t('원은 이월이익잉여금으로 들어갑니다.')}</span>
                    </div>
                    <label className="flex items-start gap-1.5 pt-1 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ackBalancing}
                        onChange={(e) => setAckBalancing(e.target.checked)}
                        className="mt-0.5 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>{t('차액을 이월이익잉여금(375)으로 대체하는 것에 동의합니다.')}</span>
                    </label>
                  </div>
                )}
              </div>

              {error && (
                <div className="p-2 rounded bg-red-50 text-red-700 dark:bg-red-900/30 text-xs flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          )}

          <div className="pt-4 mt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 border rounded-lg text-neutral-700 dark:text-neutral-300 text-sm font-medium">
              {t('닫기')}
            </button>
            {!existingOpening && (
              <button
                type="button"
                disabled={submitting || lines.length === 0 || (balancingAmount > 0 && !ackBalancing)}
                onClick={handleSave}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium flex items-center gap-1.5 shadow-sm"
              >
                {submitting ? (<><Loader2 className="w-4 h-4 animate-spin" /><span>{t('등록 중...')}</span></>) : (<span>{t('기초잔액 저장')}</span>)}
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
