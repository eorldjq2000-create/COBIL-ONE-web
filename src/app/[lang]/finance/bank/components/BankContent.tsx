'use client';

import React, { useState, useEffect, useCallback } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { ArrowLeft, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import BankUploadResult, { BankUploadResultData } from './BankUploadResult';
import BankReconcile from './BankReconcile';
import BankAutoCollectPanel from '@/components/finance/bank/BankAutoCollectPanel';
import BankCreateAccountModal from '@/components/finance/bank/BankCreateAccountModal';
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface BankAccount {
  id: string; bankName: string; accountNumber: string; alias: string; balance: number; lastSyncedAt: string;
}
const cardCls = 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800';
const BANK_PORTALS = ['KB국민은행|https://biz.kbstar.com', '신한은행|https://bizbank.shinhan.com', '우리은행|https://biz.wooribank.com',
  '하나은행|https://biz.hanabank.com', 'IBK기업은행|https://www.ibk.co.kr'].map(s => ({
  label: `${s.split('|')[0]} 기업뱅킹`, portalUrl: s.split('|')[1]
}));

const BANK_CODE_NAMES: Record<string, string> = {
  '004': 'KB국민은행', '088': '신한은행', '020': '우리은행', '081': '하나은행', '003': 'IBK기업은행', '011': 'NH농협',
};

export default function BankContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const [uploadResult, setUploadResult] = useState<BankUploadResultData | null>(null);
  const totalBalance = accounts.reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);

  const loadAccounts = useCallback(async () => {
    try {
      setLoading(true);
      const company = appUser?.company_code;
      const headers: Record<string, string> = {};
      if (company) headers['x-company-id'] = company;

      let v2Found = false;
      try {
        const res = await v2AuthFetch('/api/v2/finance/bank-cards?kind=ACCOUNTS', { headers });
        if (res.ok) {
          const json = await res.json();
          const items = json.items || [];
          if (items.length > 0) {
            const mapped: BankAccount[] = items.map((it: any) => ({
              id: it.id,
              bankName: BANK_CODE_NAMES[it.bank_code] || it.bank_code || '법인은행',
              accountNumber: it.masked_account || '****',
              alias: it.masked_account || '법인계좌',
              balance: 0,
              lastSyncedAt: it.row_version ? 'v2' : '-',
            }));
            setAccounts(mapped);
            setSelectedAccountId(prev => prev || mapped[0].id);
            v2Found = true;
          }
        }
      } catch { /* proceed to legacy */ }

      if (!v2Found) {
        const res = await v2AuthFetch('/api/v2/r/bank-accounts', { headers });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          const rawList = data.accounts || data.rows || [];
          const mapped: BankAccount[] = rawList.map((it: any) => ({
            id: it.id,
            bankName: it.bankName || BANK_CODE_NAMES[it.bank_code] || it.bank_code || '법인은행',
            accountNumber: it.accountNumber || it.masked_account || '****',
            alias: it.alias || it.masked_account || '법인계좌',
            balance: Number(it.balance || 0),
            lastSyncedAt: it.lastSyncedAt || (it.row_version ? 'v2' : '-'),
          }));
          setAccounts(mapped);
          if (mapped.length > 0) setSelectedAccountId(prev => prev || mapped[0].id);
        }
      }
    } catch (e) { console.error(e); } finally { setLoading(false); }
  }, [appUser?.company_code]);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);

  useEffect(() => {
    if (!appUser?.company_code) { setHasApiKey(false); return; }
    setHasApiKey(true);
  }, [appUser?.company_code]);

  const handleFileUpload = async (file: File, provider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', provider);
    formData.append('channelType', 'MANUAL_BANK');
    if (selectedAccountId) formData.append('account_id', selectedAccountId);
    const headers: Record<string, string> = { 'Idempotency-Key': crypto.randomUUID() };
    if (appUser?.company_code) headers['x-company-id'] = appUser.company_code;
    const res = await v2AuthFetch('/api/v2/r/bank-transactions', { method: 'POST', headers, body: formData });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof json.error === 'string' ? json.error : json.error?.message || t('업로드 실패');
      throw new Error(msg);
    }
    setUploadResult({
      newCount: json.newCount ?? 0, skippedCount: json.skippedCount ?? 0,
      invalidDateCount: json.invalidDateCount ?? 0, duplicateOccurrenceCount: json.duplicateOccurrenceCount ?? 0,
      failedRows: json.failedRows ?? [],
    });
    toast.success(t('거래명세서 엑셀 업로드가 완료되었습니다.'));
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
              <h1 className="text-xl font-bold">{t('법인 은행 계좌 & 자동 수집')}</h1>
              <p className="text-xs text-neutral-400">{t('멀티 은행 엑셀 파서 정규화 및 자동 수집 연동')}</p>
            </div>
          </div>
          <button onClick={() => setShowAdd(v => !v)}
            className="px-3 py-1.5 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-bold text-xs rounded-xl flex items-center gap-1">
            {showAdd ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}{showAdd ? t('닫기') : t('신규 계좌 등록')}
          </button>
        </header>

        {showAdd && <BankCreateAccountModal onCreated={loadAccounts} onClose={() => setShowAdd(false)} />}
        <BankAutoCollectPanel onSyncCompleted={loadAccounts} />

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
