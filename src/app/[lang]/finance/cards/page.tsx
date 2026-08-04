'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, CreditCard, RefreshCw, Send, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

interface CorpCard {
  id: string;
  cardName: string;
  cardNumber: string;
  cardHolder: string;
  limitAmount: number;
  usedAmount: number;
  status: 'APPROVAL_NEEDED' | 'APPROVED';
}

const INITIAL_CARDS: CorpCard[] = [
  { id: 'CARD-01', cardName: '신한 법인카드', cardNumber: '5421-****-****-9102', cardHolder: '정대표', limitAmount: 20000000, usedAmount: 8450000, status: 'APPROVAL_NEEDED' },
  { id: 'CARD-02', cardName: '현대 법인카드', cardNumber: '4518-****-****-3310', cardHolder: '김이사', limitAmount: 10000000, usedAmount: 3200000, status: 'APPROVED' },
];

export default function CorporateCardsPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [cards, setCards] = useState<CorpCard[]>(INITIAL_CARDS);
  const [isSandbox] = useState(process.env.NEXT_PUBLIC_FINANCE_SANDBOX !== 'false');

  const handleClaimExpense = (id: string) => {
    setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'APPROVED' } : c));
    toast.success(t('해당 카드 사용건에 대한 지출 결재 청구가 완료되었습니다.'));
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
              <h1 className="text-xl font-bold">{t('법인카드 사용 내역 & 지출 결재 연동')}</h1>
              <p className="text-xs text-neutral-400">{t('카드별 한도 소진율 및 지출 결재 1-클릭 연동')}</p>
            </div>
          </div>
          {isSandbox && <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold text-xs rounded-full border border-amber-500/20">{t('샌드박스 가드 작동 중')}</span>}
        </header>

        <div className="space-y-4 text-xs">
          {cards.map(c => {
            const pct = Math.round((c.usedAmount / c.limitAmount) * 100);
            return (
              <div key={c.id} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
                <div className="flex justify-between items-center">
                  <div className="font-bold flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-blue-500" />
                    <span>{c.cardName}</span> ({c.cardNumber}) - {c.cardHolder}
                  </div>
                  <span className="text-neutral-400">{t('한도 소진율')}: <strong className="text-blue-500">{pct}%</strong></span>
                </div>

                <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 transition-all duration-500" style={{ width: `${pct}%` }} />
                </div>

                <div className="flex justify-between items-center pt-1">
                  <div>{t('사용액')}: <strong className="text-sm">{formatCurrency(c.usedAmount)}</strong> / {formatCurrency(c.limitAmount)}</div>
                  {c.status === 'APPROVAL_NEEDED' ? (
                    <button onClick={() => handleClaimExpense(c.id)} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg flex items-center gap-1">
                      <Send className="w-3.5 h-3.5" />{t('지출 결재 청구')}
                    </button>
                  ) : (
                    <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('결재 완료')}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </SubscriptionGuard>
  );
}
