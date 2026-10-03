'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import type { BankCandidate, BankTxRow, CandidateResult } from '@/hooks/finance/useBankReconcile';

type Api = ReturnType<typeof import('@/hooks/finance/useBankReconcile').useBankReconcile>;
interface Props { tx: BankTxRow; api: Pick<Api, 'candidates' | 'post'>; onClose: () => void; onDone: () => void }

const inputCls = 'p-1.5 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent text-xs';
const btnCls = 'px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-600 text-white disabled:opacity-50';

export default function BankReconcileDetail({ tx, api, onClose, onDone }: Props) {
  const { t, formatCurrency } = useLanguage();
  const [cand, setCand] = useState<CandidateResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [tpl, setTpl] = useState('COLLECTION');
  const [party, setParty] = useState('');
  const [counter, setCounter] = useState('');
  const [date, setDate] = useState('');
  const isDeposit = tx.type === 'DEPOSIT';
  const linked = Boolean(tx.journal_id);

  const search = useCallback(async (wide = false) => {
    try { setCand(await api.candidates(tx.id, wide)); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  }, [api, tx.id]);
  useEffect(() => { if (!linked) void search(); }, [linked, search]);

  const run = async (action: string, body: unknown, ok: string) => {
    setBusy(true);
    try {
      await api.post(tx.id, action, body);
      toast.success(ok);
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const row = (c: BankCandidate, manual: boolean) => (
    <div key={c.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-neutral-100 dark:border-neutral-800">
      <span>{c.date} · {c.description} · {formatCurrency(c.total_amount)}</span>
      <button disabled={busy} className={btnCls} onClick={() => run('match', { journalId: c.id, reason: manual ? t('수동 확인') : '' }, t('대사했습니다.'))}>
        {manual ? t('수동 확인 후 연결') : t('연결')}
      </button>
    </div>
  );

  return (
    <div className="p-4 border border-blue-200 dark:border-blue-900 rounded-2xl text-xs space-y-3 bg-white dark:bg-neutral-900">
      <div className="flex justify-between font-bold">
        <span>{tx.date_ymd ?? t('날짜 미인식')} · {tx.summary} · {formatCurrency(tx.amount)}</span>
        <button onClick={onClose}>{t('닫기')}</button>
      </div>
      {linked ? (
        <div className="space-y-2">
          <div>{t('연결된 전표')}: {tx.journal_id}</div>
          {tx.reconcile_status === 'PENDING_POSTING' && (
            <button disabled={busy} className={btnCls} onClick={() => run('match', { journalId: tx.journal_id }, t('대사했습니다.'))}>
              {t('전표 확정 후 대사 완료')}
            </button>
          )}
          <div className="flex gap-2">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('해제 사유')} className={`${inputCls} flex-1`} />
            <button disabled={busy || !reason.trim()} className={btnCls} onClick={() => run('unmatch', { reason }, t('대사를 해제했습니다.'))}>
              {t('대사 해제')}
            </button>
          </div>
          {tx.match_kind === 'CREATED' && <p className="text-neutral-500">{t('만든 전표는 해제하면 역분개와 원장 취소가 함께 처리됩니다.')}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {cand?.dateUnknown && <p className="text-amber-600">{t('날짜 미인식 거래입니다. 금액만으로 찾은 후보입니다.')}</p>}
          {cand?.ambiguous && <p className="text-amber-600">{t('후보가 여러 개입니다. 직접 골라 연결하세요.')}</p>}
          {cand?.truncated && <p className="text-amber-600">{t('결과가 많아 일부만 보입니다. 검색 조건을 좁혀 주세요.')}</p>}
          {cand?.candidates.map((c) => row(c, false))}
          {cand?.manualCandidates.map((c) => row(c, true))}
          {cand && cand.candidates.length + cand.manualCandidates.length === 0 && <p className="text-neutral-500">{t('연결할 후보 전표가 없습니다.')}</p>}
          <button className="underline text-neutral-500" onClick={() => search(true)}>{t('날짜 범위 밖까지 검색')}</button>
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
            <div className="font-bold">{t('이 거래로 전표 만들기')}</div>
            <div className="flex flex-wrap gap-2">
              <select value={tpl} onChange={(e) => setTpl(e.target.value)} className={inputCls}>
                {isDeposit && <option value="COLLECTION">{t('수금 전표')}</option>}
                {!isDeposit && <option value="SUPPLIER_PAYMENT">{t('공급사 지급 전표')}</option>}
                {!isDeposit && <option value="EXPENSE">{t('경비 전표')}</option>}
              </select>
              {tpl === 'EXPENSE'
                ? <input value={counter} onChange={(e) => setCounter(e.target.value)} placeholder={t('비용 계정 코드 (예: 811)')} className={inputCls} />
                : <input value={party} onChange={(e) => setParty(e.target.value)} placeholder={t('거래처 ID')} className={inputCls} />}
              {!tx.date_ymd && <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />}
              <button disabled={busy} className={btnCls} onClick={() => run('journal', {
                template: tpl, date: date || undefined, counter_account: tpl === 'EXPENSE' ? counter : undefined,
                client_id: tpl === 'COLLECTION' ? party : undefined, supplier_id: tpl === 'SUPPLIER_PAYMENT' ? party : undefined,
              }, t('전표를 만들었습니다.'))}>{t('전표 만들기')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
