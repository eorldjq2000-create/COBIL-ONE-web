'use client';

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Landmark, RefreshCw, Upload, CheckCircle2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { parseBankExcelRow, StandardTransaction } from '@/lib/excelParser';
import { toast } from 'sonner';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { doc, getDoc, collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface BankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  alias: string;
  balance: number;
  lastSyncedAt: string;
}

const INITIAL_ACCOUNTS: BankAccount[] = [
  { id: 'ACC-01', bankName: 'KB국민은행', accountNumber: '123402-04-567890', alias: '법인 주계좌', balance: 145800000, lastSyncedAt: '방금 전' },
  { id: 'ACC-02', bankName: '신한은행', accountNumber: '110-482-998812', alias: '원자재 구매 전용', balance: 38200000, lastSyncedAt: '10분 전' },
];

export default function BankContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [accounts, setAccounts] = useState<BankAccount[]>(INITIAL_ACCOUNTS);
  const [processedHashes, setProcessedHashes] = useState<Set<string>>(new Set(['123402-04-567890_2026-08-04_1500000_배송비']));
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);

  useEffect(() => {
    async function checkApiKey() {
      if (!appUser?.company_code) {
        setHasApiKey(false);
        return;
      }
      try {
        const docRef = doc(db, 'Companies', appUser.company_code);
        const snap = await getDoc(docRef);
        const data = snap.data();
        const bankKey = data?.apiKeys?.openbanking || data?.bank_api_key;
        setHasApiKey(Boolean(bankKey));
      } catch (err) {
        console.error('Failed to check Bank API key:', err);
        setHasApiKey(false);
      }
    }
    checkApiKey();
  }, [appUser?.company_code]);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(
      collection(db, 'Companies', appUser.company_code, 'BankTransactions'),
      orderBy('created_at', 'desc')
    );
    const unsub = onSnapshot(q, (snap) => {
      let addedAmount = 0;
      snap.docs.forEach(docSnap => {
        const data = docSnap.data();
        if (data.amount) addedAmount += Number(data.amount);
      });
      if (addedAmount > 0) {
        setAccounts(prev => prev.map((acc, idx) => idx === 0 ? {
          ...acc,
          balance: 145800000 + addedAmount,
          lastSyncedAt: '수동 명세서 파싱 반영 완료'
        } : acc));
      }
    });
    return () => unsub();
  }, [appUser?.company_code]);

  const totalBalance = accounts.reduce((sum, acc) => sum + acc.balance, 0);

  const handleSimulateExcelUpload = () => {
    const sampleRow = { '처리일자': '2026-08-04 15:30', '적요': '원자재 결제', '찾으신금액': 2500000 };
    const parsedTx = parseBankExcelRow(accounts[0].accountNumber, sampleRow);

    if (!parsedTx) return toast.error(t('엑셀 입출금 파싱에 실패했습니다.'));

    if (processedHashes.has(parsedTx.hash)) {
      return toast.warning(t('중복 트랜잭션 방지 해시가 감지되어 이중 적재가 차단되었습니다.'));
    }

    setProcessedHashes(prev => new Set(prev).add(parsedTx.hash));
    setAccounts(prev => prev.map((acc, idx) => idx === 0 ? {
      ...acc,
      balance: acc.balance - parsedTx.amount,
      lastSyncedAt: '엑셀 수동 업로드 완료'
    } : acc));

    toast.success(t(`[${accounts[0].bankName}] 엑셀 입출금 ${formatCurrency(parsedTx.amount)}건이 정규화 적재되었습니다.`));
  };

  const handleFileUpload = async (file: File, selectedProvider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', selectedProvider);
    formData.append('channelType', 'MANUAL_BANK');

    const res = await fetch('/api/finance/fallback', {
      method: 'POST',
      body: formData,
    });

    const result = await res.json();
    if (!res.ok) {
      throw new Error(result.error || '은행 거래명세서 업로드 실패');
    }
    toast.success(t(`${selectedProvider} 엑셀 거래명세서 수동 업로드 완료 (WORM 감사 보존)`));
  };

  if (hasApiKey === null) {
    return (
      <SubscriptionGuard moduleId="finance">
        <div className="p-8 text-center text-sm text-neutral-400">API 연동 상태 확인 중...</div>
      </SubscriptionGuard>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('법인 은행 계좌 & 엑셀 수동 연동 폴백')}</h1>
              <p className="text-xs text-neutral-400">{t('멀티 은행 엑셀 파서 정규화 및 중복 방지 해시 가드')}</p>
            </div>
          </div>
          {hasApiKey && (
            <button onClick={handleSimulateExcelUpload} className="px-3 py-1.5 bg-blue-600 text-white font-bold text-xs rounded-xl flex items-center gap-1">
              <Upload className="w-3.5 h-3.5" />{t('은행 엑셀 명세서 드롭 업로드')}
            </button>
          )}
        </header>

        {!hasApiKey ? (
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
        ) : (
          <>
            <div className="p-6 bg-gradient-to-r from-blue-600 to-indigo-700 text-white rounded-3xl shadow-xl space-y-2">
              <div className="text-xs opacity-80">{t('전 계좌 합산 총 보유 잔액')}</div>
              <div className="text-3xl font-black">{formatCurrency(totalBalance)}</div>
            </div>

            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
              {accounts.map(acc => (
                <div key={acc.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{acc.bankName}</span>
                      {acc.alias} ({acc.accountNumber})
                    </div>
                    <div className="text-[11px] text-neutral-400 mt-1">{t('동기화')}: {acc.lastSyncedAt}</div>
                  </div>
                  <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">{formatCurrency(acc.balance)}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </SubscriptionGuard>
  );
}

