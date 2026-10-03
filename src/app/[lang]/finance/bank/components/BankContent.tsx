'use client';

import React, { useState, useEffect, useCallback } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { ArrowLeft, Landmark, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { doc, getDoc, collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import BankUploadResult, { BankUploadResultData } from './BankUploadResult';
import BankReconcile from './BankReconcile';
interface BankAccount {
  id: string; bankName: string; accountNumber: string; alias: string; balance: number; lastSyncedAt: string;
}
const cardCls = 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800';
const inputCls = 'w-full p-2 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent';
const BANK_PORTALS = ['KB국민은행|https://biz.kbstar.com', '신한은행|https://bizbank.shinhan.com', '우리은행|https://biz.wooribank.com',
  '하나은행|https://biz.hanabank.com', 'IBK기업은행|https://www.ibk.co.kr'].map(s => ({
  label: `${s.split('|')[0]} 기업뱅킹`, portalUrl: s.split('|')[1]
}));
const FORM_FIELDS = [
  { label: '계좌번호', key: 'accNo', ph: '123-456-789012', type: 'text' }, { label: '계좌 별칭', key: 'alias', ph: '법인 주계좌', type: 'text' },
  { label: '시작 잔액 (원)', key: 'initBal', ph: '0', type: 'number' },
] as const;
export default function BankContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ bankName: 'KB국민은행', accNo: '', alias: '', initBal: '0' });
  const [submitting, setSubmitting] = useState(false);
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const [uploadResult, setUploadResult] = useState<BankUploadResultData | null>(null);
  const updateForm = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));
  const totalBalance = accounts.reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);
  const loadAccounts = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/finance/bank/accounts');
      if (!res.ok) return;
      const data = (await res.json()).accounts || [];
      setAccounts(data);
      if (data.length > 0) setSelectedAccountId(prev => prev || data[0].id);
    } catch (e) { console.error(e); } finally { setLoading(false); }
  }, []);
  useEffect(() => { loadAccounts(); }, [loadAccounts]);
  useEffect(() => {
    if (!appUser?.company_code) { setHasApiKey(false); return; }
    getDoc(doc(db, 'Companies', appUser.company_code)).then(snap => {
      setHasApiKey(Boolean(snap.data()?.apiKeys?.openbanking || snap.data()?.bank_api_key));
    }).catch(() => setHasApiKey(false));
  }, [appUser?.company_code]);
  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(collection(db, 'Companies', appUser.company_code, 'BankTransactions'), orderBy('created_at', 'desc'), limit(1));
    return onSnapshot(q, () => { loadAccounts(); }, () => toast.error(t('데이터를 불러오지 못했습니다')));
  }, [appUser?.company_code, loadAccounts, t]);
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.accNo.trim()) return toast.error(t('계좌번호를 입력해주세요.'));
    try {
      setSubmitting(true);
      const res = await fetch('/api/finance/bank/accounts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE', payload: {
          bankName: form.bankName, accountNumber: form.accNo.trim(), alias: form.alias.trim(), initialBalance: Number(form.initBal) || 0,
        } }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t('계좌 등록에 실패했습니다.'));
      toast.success(t('신규 계좌가 성공적으로 등록되었습니다.'));
      setForm({ bankName: 'KB국민은행', accNo: '', alias: '', initBal: '0' });
      setShowAdd(false);
      await loadAccounts();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally { setSubmitting(false); }
  };
  const handleFileUpload = async (file: File, provider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', provider);
    formData.append('channelType', 'MANUAL_BANK');
    if (selectedAccountId) formData.append('account_id', selectedAccountId);
    const res = await fetch('/api/finance/fallback', { method: 'POST', body: formData });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || t('업로드 실패'));
    setUploadResult({
      newCount: json.newCount ?? 0, skippedCount: json.skippedCount ?? 0,
      invalidDateCount: json.invalidDateCount ?? 0, duplicateOccurrenceCount: json.duplicateOccurrenceCount ?? 0,
      failedRows: json.failedRows ?? [],
    });
    toast.success(t(`${provider} 엑셀 거래명세서 수동 업로드 완료 (WORM 감사 보존)`));
    await loadAccounts();
  };
  if (hasApiKey === null) {
    return <SubscriptionGuard moduleId="finance"><div className="p-8 text-center text-xs text-neutral-400">{t('API 연동 상태 확인 중...')}</div></SubscriptionGuard>;
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${lang}/dashboard`} className={`p-2 ${cardCls} rounded-xl hover:bg-neutral-100`}><ArrowLeft className="w-5 h-5" /></Link>
            <div>
              <h1 className="text-xl font-bold">{t('법인 은행 계좌 & 엑셀 수동 연동 폴백')}</h1>
              <p className="text-xs text-neutral-400">{t('멀티 은행 엑셀 파서 정규화 및 중복 방지 해시 가드')}</p>
            </div>
          </div>
          <button onClick={() => setShowAdd(v => !v)}
            className="px-3 py-1.5 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-bold text-xs rounded-xl flex items-center gap-1">
            {showAdd ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}{showAdd ? t('닫기') : t('신규 계좌 등록')}
          </button>
        </header>
        {showAdd && (
          <form onSubmit={handleCreateAccount} className={`p-4 ${cardCls} rounded-2xl shadow-sm space-y-3`}>
            <div className="font-bold text-xs flex items-center gap-2"><Landmark className="w-4 h-4 text-blue-600" />{t('신규 법인 계좌 등록')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              <div>
                <label className="block text-neutral-500 mb-0.5">{t('은행명')}</label>
                <select value={form.bankName} onChange={e => updateForm('bankName', e.target.value)} className={inputCls}>
                  {['KB국민은행', '신한은행', '우리은행', '하나은행', 'IBK기업은행'].map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              {FORM_FIELDS.map(f => (
                <div key={f.key}>
                  <label className="block text-neutral-500 mb-0.5">{t(f.label)}</label>
                  <input type={f.type} value={form[f.key]} placeholder={f.ph} className={inputCls}
                    onChange={e => updateForm(f.key, e.target.value)} />
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={submitting} className="px-4 py-1.5 bg-blue-600 text-white font-bold text-xs rounded-lg">
                {submitting ? t('등록 중...') : t('계좌 등록')}
              </button>
            </div>
          </form>
        )}
        <div className="p-6 bg-gradient-to-r from-blue-600 to-indigo-700 text-white rounded-3xl shadow-xl space-y-1">
          <div className="text-xs opacity-80">{t('전 계좌 합산 총 보유 잔액')}</div>
          <div className="text-3xl font-black">{formatCurrency(totalBalance)}</div>
        </div>
        {uploadResult && <BankUploadResult result={uploadResult} onClose={() => setUploadResult(null)} />}
        {loading ? <div className="p-6 text-center text-xs text-neutral-400">{t('계좌 목록 불러오는 중...')}</div> : accounts.length === 0 ? (
          <div className={`p-8 text-center ${cardCls} rounded-2xl text-xs text-neutral-500`}>
            {t('등록된 계좌가 없습니다 — 계좌를 등록하고 거래내역 엑셀을 올리세요')}
          </div>
        ) : (
          <div className={`${cardCls} rounded-2xl divide-y divide-neutral-100 dark:divide-neutral-800 text-xs`}>
            {accounts.map(acc => (
              <div key={acc.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{acc.bankName}</span>
                    <span>{acc.alias} ({acc.accountNumber})</span>
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1">{t('동기화')}: {acc.lastSyncedAt}</div>
                </div>
                <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">{formatCurrency(acc.balance)}</div>
              </div>
            ))}
          </div>
        )}
        {accounts.length > 0 && <BankReconcile accounts={accounts} />}
        {!hasApiKey && (
          <div className="flex flex-col items-center pt-4 space-y-3">
            {accounts.length > 0 && (
              <div className={`w-full max-w-2xl flex items-center justify-between ${cardCls} p-3 rounded-xl text-xs`}>
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">{t('업로드 대상 계좌 선택')}</span>
                <select value={selectedAccountId} onChange={e => setSelectedAccountId(e.target.value)}
                  className="p-1.5 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent font-medium">
                  {accounts.map(acc => <option key={acc.id} value={acc.id}>{acc.bankName} - {acc.alias} ({acc.accountNumber})</option>)}
                </select>
              </div>
            )}
            <ApiFallbackView
              title={t('오픈뱅킹 API 키 미등록 — 수동 거래명세서 폴백 모드')}
              description={t('회사 오픈뱅킹 API 키가 등록되지 않았습니다. 금융기관 인터넷뱅킹에서 입출금 거래명세서(Excel/CSV)를 다운로드하여 아래에 업로드하십시오.')}
              channelType="MANUAL_BANK" dropdownOptions={BANK_PORTALS} onFileUpload={handleFileUpload}
            />
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
