"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, FileText } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import type { LedgerSide } from '@/services/finance/ledgerQuery';
import type { CounterpartyData } from '@/services/finance/counterparties';
import type { ManualLedgerKind } from '@/services/finance/manualLedger';
import { toKstDateString } from '@/lib/kst';

interface ManualLedgerModalProps {
  isOpen: boolean;
  side: LedgerSide;
  counterparties: CounterpartyData[];
  onClose: () => void;
  onSubmit: (p: {
    kind: ManualLedgerKind; clientId: string; amount: number; date: string; memo?: string; accountCode?: string;
  }) => Promise<void>;
}

export function ManualLedgerModal({ isOpen, side, counterparties, onClose, onSubmit }: ManualLedgerModalProps) {
  const { t } = useLanguage();
  const [kind, setKind] = useState<ManualLedgerKind>(side === 'AR' ? 'SALE' : 'PURCHASE');
  const [clientId, setClientId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(toKstDateString());
  const [memo, setMemo] = useState('');
  const [accountCode, setAccountCode] = useState('251');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      setError(t('거래처를 선택해주세요.'));
      return;
    }
    const numAmount = parseInt(amount, 10);
    if (!numAmount || numAmount <= 0) {
      setError(t('금액은 1원 이상의 숫자여야 합니다.'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        kind,
        clientId,
        amount: numAmount,
        date,
        memo: memo.trim() || undefined,
        accountCode: side === 'AP' ? accountCode : undefined,
      });
      setAmount('');
      setMemo('');
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('수기 등록 실패'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-500" />
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
              {side === 'AR' ? t('매출/수금 수기 등록') : t('매입/지급 수기 등록')}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 text-xs font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('구분')} *</label>
              <select
                value={kind}
                onChange={e => setKind(e.target.value as ManualLedgerKind)}
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-bold"
              >
                {side === 'AR' ? (
                  <>
                    <option value="SALE">{t('수기 매출 (SALE)')}</option>
                    <option value="COLLECTION">{t('수기 수금 (COLLECTION)')}</option>
                    <option value="OPENING_AR">{t('기초잔액 (OPENING)')}</option>
                  </>
                ) : (
                  <>
                    <option value="PURCHASE">{t('수기 매입 (PURCHASE)')}</option>
                    <option value="PAYMENT">{t('수기 지급 (PAYMENT)')}</option>
                    <option value="OPENING_AP">{t('기초잔액 (OPENING)')}</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('거래처')} *</label>
              <select
                value={clientId}
                onChange={e => setClientId(e.target.value)}
                required
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-medium"
              >
                <option value="">{t('-- 거래처 선택 --')}</option>
                {counterparties.map(c => (
                  <option key={c.id} value={c.id}>{c.client_name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('금액')} *</label>
              <input
                type="number" min="1" required value={amount}
                onChange={e => setAmount(e.target.value)} placeholder="100000"
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('거래일자')} *</label>
              <input
                type="date" required value={date} onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-mono"
              />
            </div>
          </div>

          {side === 'AP' && (
            <div>
              <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('계정 코드')}</label>
              <select
                value={accountCode} onChange={e => setAccountCode(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 font-bold"
              >
                <option value="251">{t('251 외상매입금 (일반 매입)')}</option>
                <option value="253">{t('253 미지급금 (경비/기타)')}</option>
              </select>
            </div>
          )}

          <div>
            <label className="block font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('적요 / 메모')}</label>
            <input
              type="text" value={memo} onChange={e => setMemo(e.target.value)}
              placeholder={t('거래 내용 메모 입력')}
              className="w-full px-3 py-2 border rounded-xl dark:bg-neutral-800 dark:border-neutral-700"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 font-bold"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50"
            >
              {submitting ? t('등록 중...') : t('수기 등록')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
