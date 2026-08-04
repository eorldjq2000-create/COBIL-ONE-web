'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Landmark, RefreshCw, Plus, CheckCircle2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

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
  { id: 'ACC-03', bankName: 'IBK기업은행', accountNumber: '018-9201-4401', alias: '급여 지급 전용', balance: 92400000, lastSyncedAt: '1시간 전' },
];

export default function BankManagementPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [accounts, setAccounts] = useState<BankAccount[]>(INITIAL_ACCOUNTS);
  const [isSandbox] = useState(process.env.NEXT_PUBLIC_FINANCE_SANDBOX !== 'false');

  const totalBalance = accounts.reduce((sum, acc) => sum + acc.balance, 0);

  const handleSyncScraping = () => {
    setAccounts(prev => prev.map(acc => ({
      ...acc,
      balance: acc.balance + Math.floor(Math.random() * 500000) - 200000,
      lastSyncedAt: '방금 전 (스크래핑 완료)'
    })));
    toast.success(t('전 은행 법인 계좌 입출금 스크래핑이 완료되었습니다.'));
  };

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('법인 은행 계좌 & 실시간 잔액 모니터링')}</h1>
              <p className="text-xs text-neutral-400">{t('주요 은행 계좌 스크래핑 및 입출금 잔액 종합 현황')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isSandbox && <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold text-xs rounded-full border border-amber-500/20">{t('샌드박스 가드 작동 중')}</span>}
            <button onClick={handleSyncScraping} className="px-3 py-1.5 bg-blue-600 text-white font-bold text-xs rounded-xl flex items-center gap-1">
              <RefreshCw className="w-3.5 h-3.5" />{t('실시간 스크래핑')}
            </button>
          </div>
        </header>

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
              <div className="text-right">
                <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">{formatCurrency(acc.balance)}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </SubscriptionGuard>
  );
}
