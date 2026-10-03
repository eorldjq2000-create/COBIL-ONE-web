'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useBankReconcile, type BankTxRow, type ReconcileStatus } from '@/hooks/finance/useBankReconcile';
import BankReconcileDetail from './BankReconcileDetail';

interface Account { id: string; bankName: string; alias: string; accountNumber: string }

const listCls = 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl '
  + 'divide-y divide-neutral-100 dark:divide-neutral-800 text-xs';
const openCls = 'px-2.5 py-1 rounded-lg bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-bold';
const selectCls = 'p-1.5 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent text-xs';

export default function BankReconcile({ accounts }: { accounts: Account[] }) {
  const { t, formatCurrency } = useLanguage();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [status, setStatus] = useState<ReconcileStatus>('UNMATCHED');
  const [open, setOpen] = useState<BankTxRow | null>(null);
  const api = useBankReconcile(accountId);
  const { load } = api;

  useEffect(() => { if (!accountId && accounts[0]) setAccountId(accounts[0].id); }, [accountId, accounts]);
  useEffect(() => { void load(status).catch(() => undefined); }, [load, status]);

  if (accounts.length === 0) return null;
  const done = () => { setOpen(null); void load(status); };
  const badge = (r: BankTxRow) => (r.reconcile_status === 'MATCHED' ? t('대사 완료')
    : r.reconcile_status === 'PENDING_POSTING' ? t('전표 확정 대기') : t('미대사'));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold text-sm">{t('통장 대사')}</h2>
        <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={selectCls}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.bankName} - {a.alias} ({a.accountNumber})</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as ReconcileStatus)} className={selectCls}>
          <option value="UNMATCHED">{t('미대사')}</option>
          <option value="MATCHED">{t('대사 완료')}</option>
          <option value="ALL">{t('전체')}</option>
        </select>
      </div>
      {open && <BankReconcileDetail key={open.id} tx={open} api={api} onClose={() => setOpen(null)} onDone={done} />}
      <div className={listCls}>
        {api.rows.length === 0 && !api.loading && <div className="p-6 text-center text-neutral-500">{t('표시할 거래가 없습니다.')}</div>}
        {api.rows.map((r) => (
          <div key={r.id} className="p-3 flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold">{r.summary || '-'}</div>
              <div className="text-[11px] text-neutral-400">{r.date_ymd ?? t('날짜 미인식')} · {badge(r)}</div>
            </div>
            <div className="flex items-center gap-3">
              <span className={r.type === 'DEPOSIT' ? 'font-black text-emerald-600' : 'font-black text-rose-600'}>
                {r.type === 'DEPOSIT' ? '+' : '-'}{formatCurrency(r.amount)}
              </span>
              <button onClick={() => setOpen(r)} className={openCls}>
                {r.reconcile_status === 'MATCHED' ? t('상세') : t('대사')}
              </button>
            </div>
          </div>
        ))}
      </div>
      {api.nextCursor && (
        <button disabled={api.loading} onClick={() => void load(status, api.nextCursor ?? undefined)} className="text-xs underline text-neutral-500">
          {t('더 보기')}
        </button>
      )}
    </section>
  );
}
