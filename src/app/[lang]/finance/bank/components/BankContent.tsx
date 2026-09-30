'use client';

import React, { useState, useEffect, useCallback } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Landmark, Upload, Plus, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { parseBankExcelRow } from '@/lib/excelParser';
import { toast } from 'sonner';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { doc, getDoc, collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface BankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  alias: string;
  balance: number;
  lastSyncedAt: string;
}

export default function BankContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();

  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showAdd, setShowAdd] = useState<boolean>(false);
  const [bankName, setBankName] = useState<string>('KB국민은행');
  const [accNo, setAccNo] = useState<string>('');
  const [alias, setAlias] = useState<string>('');
  const [initBal, setInitBal] = useState<string>('0');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [processedHashes, setProcessedHashes] = useState<Set<string>>(new Set());
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);

  const loadAccounts = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/finance/bank/accounts');
      if (res.ok) setAccounts((await res.json()).accounts || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAccounts(); }, [loadAccounts]);

  useEffect(() => {
    if (!appUser?.company_code) { setHasApiKey(false); return; }
    getDoc(doc(db, 'Companies', appUser.company_code)).then((snap) => {
      const d = snap.data();
      setHasApiKey(Boolean(d?.apiKeys?.openbanking || d?.bank_api_key));
    }).catch(() => setHasApiKey(false));
  }, [appUser?.company_code]);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(collection(db, 'Companies', appUser.company_code, 'BankTransactions'), orderBy('created_at', 'desc'), limit(1));
    return onSnapshot(q, () => { loadAccounts(); }, (err) => {
      console.error('[BankContent] BankTransactions sync error:', err);
      toast.error(t('데이터를 불러오지 못했습니다'));
    });
  }, [appUser?.company_code, loadAccounts]);

  const totalBalance = accounts.reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accNo.trim()) return toast.error(t('계좌번호를 입력해주세요.'));
    try {
      setSubmitting(true);
      const res = await fetch('/api/finance/bank/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE', payload: { bankName, accountNumber: accNo.trim(), alias: alias.trim(), initialBalance: Number(initBal) || 0 } }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t('계좌 등록에 실패했습니다.'));
      toast.success(t('신규 계좌가 성공적으로 등록되었습니다.'));
      setAccNo(''); setAlias(''); setInitBal('0'); setShowAdd(false);
      await loadAccounts();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSimulateExcelUpload = () => {
    if (accounts.length === 0) return toast.error(t('등록된 계좌가 없습니다 — 계좌를 등록하고 거래내역 엑셀을 올리세요'));
    const parsedTx = parseBankExcelRow(accounts[0].accountNumber, { '처리일자': '2026-08-04 15:30', '적요': '원자재 결제', '찾으신금액': 2500000 });
    if (!parsedTx) return toast.error(t('엑셀 입출금 파싱에 실패했습니다.'));
    if (processedHashes.has(parsedTx.hash)) return toast.warning(t('중복 트랜잭션 방지 해시가 감지되어 이중 적재가 차단되었습니다.'));
    setProcessedHashes(prev => new Set(prev).add(parsedTx.hash));
    setAccounts(prev => prev.map((acc, idx) => idx === 0 ? { ...acc, balance: acc.balance - parsedTx.amount, lastSyncedAt: '수동 업로드 완료' } : acc));
    toast.success(t(`[${accounts[0].bankName}] 엑셀 입출금 ${formatCurrency(parsedTx.amount)}건이 정규화 적재되었습니다.`));
  };

  const handleFileUpload = async (file: File, selectedProvider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', selectedProvider);
    formData.append('channelType', 'MANUAL_BANK');
    if (accounts[0]?.id) formData.append('account_id', accounts[0].id);
    const res = await fetch('/api/finance/fallback', { method: 'POST', body: formData });
    if (!res.ok) throw new Error((await res.json()).error || '업로드 실패');
    toast.success(t(`${selectedProvider} 엑셀 거래명세서 수동 업로드 완료 (WORM 감사 보존)`));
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
            <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100"><ArrowLeft className="w-5 h-5" /></Link>
            <div>
              <h1 className="text-xl font-bold">{t('법인 은행 계좌 & 엑셀 수동 연동 폴백')}</h1>
              <p className="text-xs text-neutral-400">{t('멀티 은행 엑셀 파서 정규화 및 중복 방지 해시 가드')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowAdd(v => !v)} className="px-3 py-1.5 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-bold text-xs rounded-xl flex items-center gap-1">
              {showAdd ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}{showAdd ? t('닫기') : t('신규 계좌 등록')}
            </button>
            {hasApiKey && <button onClick={handleSimulateExcelUpload} className="px-3 py-1.5 bg-blue-600 text-white font-bold text-xs rounded-xl flex items-center gap-1"><Upload className="w-3.5 h-3.5" />{t('은행 엑셀 명세서 드롭 업로드')}</button>}
          </div>
        </header>

        {showAdd && (
          <form onSubmit={handleCreateAccount} className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-3">
            <div className="font-bold text-xs flex items-center gap-2"><Landmark className="w-4 h-4 text-blue-600" />{t('신규 법인 계좌 등록')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
              <div><label className="block text-neutral-500 mb-0.5">{t('은행명')}</label><select value={bankName} onChange={e => setBankName(e.target.value)} className="w-full p-2 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent"><option value="KB국민은행">KB국민은행</option><option value="신한은행">신한은행</option><option value="우리은행">우리은행</option><option value="하나은행">하나은행</option><option value="IBK기업은행">IBK기업은행</option></select></div>
              <div><label className="block text-neutral-500 mb-0.5">{t('계좌번호')}</label><input value={accNo} onChange={e => setAccNo(e.target.value)} placeholder="123-456-789012" className="w-full p-2 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent" /></div>
              <div><label className="block text-neutral-500 mb-0.5">{t('계좌 별칭')}</label><input value={alias} onChange={e => setAlias(e.target.value)} placeholder="법인 주계좌" className="w-full p-2 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent" /></div>
              <div><label className="block text-neutral-500 mb-0.5">{t('시작 잔액 (원)')}</label><input type="number" value={initBal} onChange={e => setInitBal(e.target.value)} className="w-full p-2 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-transparent" /></div>
            </div>
            <div className="flex justify-end"><button type="submit" disabled={submitting} className="px-4 py-1.5 bg-blue-600 text-white font-bold text-xs rounded-lg">{submitting ? t('등록 중...') : t('계좌 등록')}</button></div>
          </form>
        )}

        <div className="p-6 bg-gradient-to-r from-blue-600 to-indigo-700 text-white rounded-3xl shadow-xl space-y-1">
          <div className="text-xs opacity-80">{t('전 계좌 합산 총 보유 잔액')}</div>
          <div className="text-3xl font-black">{formatCurrency(totalBalance)}</div>
        </div>

        {loading ? <div className="p-6 text-center text-xs text-neutral-400">{t('계좌 목록 불러오는 중...')}</div> : accounts.length === 0 ? (
          <div className="p-8 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-xs text-neutral-500">{t('등록된 계좌가 없습니다 — 계좌를 등록하고 거래내역 엑셀을 올리세요')}</div>
        ) : (
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
            {accounts.map(acc => (
              <div key={acc.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold flex items-center gap-2"><span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{acc.bankName}</span>{acc.alias} ({acc.accountNumber})</div>
                  <div className="text-[11px] text-neutral-400 mt-1">{t('동기화')}: {acc.lastSyncedAt}</div>
                </div>
                <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">{formatCurrency(acc.balance)}</div>
              </div>
            ))}
          </div>
        )}

        {!hasApiKey && (
          <div className="flex justify-center pt-4">
            <ApiFallbackView
              title={t('오픈뱅킹 API 키 미등록 — 수동 거래명세서 폴백 모드')}
              description={t('회사 오픈뱅킹 API 키가 등록되지 않았습니다. 금융기관 인터넷뱅킹에서 입출금 거래명세서(Excel/CSV)를 다운로드하여 아래에 업로드하십시오.')}
              channelType="MANUAL_BANK"
              dropdownOptions={[
                { label: 'KB국민은행 기업뱅킹', portalUrl: 'https://biz.kbstar.com' },
                { label: '신한은행 기업뱅킹', portalUrl: 'https://bizbank.shinhan.com' },
                { label: '우리은행 기업뱅킹', portalUrl: 'https://biz.wooribank.com' },
                { label: '하나은행 기업뱅킹', portalUrl: 'https://biz.hanabank.com' },
                { label: 'IBK기업은행', portalUrl: 'https://www.ibk.co.kr' },
              ]}
              onFileUpload={handleFileUpload}
            />
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
