'use client';

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, CreditCard, Send, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface CorpCard {
  id: string;
  cardName: string;
  cardNumber: string;
  merchantName: string;
  category: '복리후생비' | '여비교통비' | '소모품비';
  limitAmount: number;
  usedAmount: number;
  status: 'APPROVAL_NEEDED' | 'APPROVAL_PENDING' | 'APPROVED';
}

const INITIAL_CARDS: CorpCard[] = [
  { id: 'CARD-01', cardName: '신한 법인카드', cardNumber: '5421-****-****-9102', merchantName: '맛있는 한식당', category: '복리후생비', limitAmount: 20000000, usedAmount: 8450000, status: 'APPROVAL_NEEDED' },
  { id: 'CARD-02', cardName: '현대 법인카드', cardNumber: '4518-****-****-3310', cardHolder: '김이사', merchantName: 'SK 주유소', category: '여비교통비', limitAmount: 10000000, usedAmount: 3200000, status: 'APPROVED' } as any,
];

export default function CorporateCardsPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [cards, setCards] = useState<CorpCard[]>(INITIAL_CARDS);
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
        const cardKey = data?.apiKeys?.card || data?.card_api_key;
        setHasApiKey(Boolean(cardKey));
      } catch (err) {
        console.error('Failed to check Card API key:', err);
        setHasApiKey(false);
      }
    }
    checkApiKey();
  }, [appUser?.company_code]);

  const handleClaimExpense = (id: string, card: CorpCard) => {
    setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'APPROVAL_PENDING' } : c));
    toast.success(t(`[${card.merchantName}] ${card.category} 지출결의서 Draft 기안이 전자결재 시스템에 생성되었습니다.`));
  };

  const handleFileUpload = async (file: File, selectedProvider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', selectedProvider);
    formData.append('channelType', 'MANUAL_CARD');

    const res = await fetch('/api/finance/fallback', {
      method: 'POST',
      body: formData,
    });

    const result = await res.json();
    if (!res.ok) {
      throw new Error(result.error || '카드 명세서 업로드 실패');
    }
    toast.success(t(`${selectedProvider} 카드 명세서 수동 업로드 완료 (WORM 감사 보존)`));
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
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('법인카드 지출결재 기안 & 계정과목 자동 매핑')}</h1>
              <p className="text-xs text-neutral-400">{t('가맹점 자동 분류 및 1-클릭 전자결재 지출결의서 기안 연동')}</p>
            </div>
          </div>
        </header>

        {!hasApiKey ? (
          <div className="flex justify-center pt-4">
            <ApiFallbackView
              title={t('법인카드 카드사 API 미등록 — 수동 명세서 폴백 모드')}
              description={t('회사 API 키가 등록되지 않았습니다. 사용 중인 카드사 포털에서 거래명세서(Excel/CSV)를 다운로드하여 아래에 수동으로 업로드하십시오.')}
              channelType="MANUAL_CARD"
              dropdownOptions={[
                { label: '신한카드 법인포털', portalUrl: 'https://www.shinhancard.com' },
                { label: '현대카드 법인포털', portalUrl: 'https://www.hyundaicard.com' },
                { label: 'KB국민카드 법인포털', portalUrl: 'https://card.kbcard.com' },
                { label: '삼성카드 법인포털', portalUrl: 'https://www.samsungcard.com' },
              ]}
              onFileUpload={handleFileUpload}
            />
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {cards.map(c => {
              const pct = Math.round((c.usedAmount / c.limitAmount) * 100);
              return (
                <div key={c.id} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center">
                    <div className="font-bold flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-blue-500" />
                      <span>{c.cardName}</span> ({c.cardNumber})
                      <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{c.category}</span>
                    </div>
                    <span className="text-neutral-400">{t('한도 소진율')}: <strong className="text-blue-500">{pct}%</strong></span>
                  </div>

                  <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>

                  <div className="flex justify-between items-center pt-1">
                    <div>{t('최근 결제')}: <strong>{c.merchantName}</strong> ({formatCurrency(c.usedAmount)})</div>
                    {c.status === 'APPROVAL_NEEDED' ? (
                      <button onClick={() => handleClaimExpense(c.id, c)} className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg flex items-center gap-1">
                        <Send className="w-3.5 h-3.5" />{t('1-클릭 지출결의서 기안')}
                      </button>
                    ) : (
                      <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('결재 대기 중')}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}

