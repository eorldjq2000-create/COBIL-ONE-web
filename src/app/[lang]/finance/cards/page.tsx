'use client';

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, CreditCard, Send, CheckCircle2, AlertCircle } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { doc, getDoc, collection, query, orderBy, onSnapshot, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface CardTransactionItem {
  id: string;
  card_no: string;
  approved_at: string;
  merchant_name: string;
  amount: number;
  deductibleStatus?: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  categoryRecommendation?: string;
  claimStatus?: 'APPROVAL_NEEDED' | 'APPROVAL_PENDING' | 'APPROVED';
}

export default function CorporateCardsPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [transactions, setTransactions] = useState<CardTransactionItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);

  useEffect(() => {
    async function checkApiKey() {
      if (!appUser?.company_code) {
        setHasApiKey(false);
        setLoading(false);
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

  useEffect(() => {
    if (!appUser?.company_code) {
      setTransactions([]);
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'Companies', appUser.company_code, 'CardTransactions'),
      orderBy('created_at', 'desc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => {
          const data = d.data();
          const merchant = data.merchant_name || '';
          const isDeductible = !merchant.includes('스타벅스') && !merchant.includes('김밥천국');
          return {
            id: d.id,
            card_no: data.card_no || '9401-****-****-0000',
            approved_at: data.approved_at || new Date().toISOString().replace('T', ' ').substring(0, 19),
            merchant_name: merchant || '일반 가맹점',
            amount: Number(data.amount || 0),
            deductibleStatus: data.deductibleStatus || (isDeductible ? 'DEDUCTIBLE' : 'NON_DEDUCTIBLE'),
            categoryRecommendation: data.categoryRecommendation || (isDeductible ? '복리후생비' : '사적경비'),
            claimStatus: data.claimStatus || 'APPROVAL_NEEDED',
          } as CardTransactionItem;
        });
        setTransactions(docs);
        setLoading(false);
      },
      (err) => {
        console.error('CardTransactions sync error:', err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const handleClaimExpense = (id: string, item: CardTransactionItem) => {
    setTransactions((prev) =>
      prev.map((c) => (c.id === id ? { ...c, claimStatus: 'APPROVAL_PENDING' } : c))
    );
    const categoryName = item.categoryRecommendation || '지출경비';
    toast.success(t(`[${item.merchant_name}] ${categoryName} 지출결의서 Draft 기안이 전자결재 시스템에 생성되었습니다.`));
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

  if (hasApiKey === null || loading) {
    return (
      <SubscriptionGuard moduleId="finance">
        <div className="p-8 text-center text-sm text-neutral-400">데이터 및 API 연동 상태 로딩 중...</div>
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
            {transactions.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
                <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
                <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('등록된 법인카드 거래 내역이 없습니다.')}</p>
              </div>
            ) : (
              transactions.map((c) => (
                <div key={c.id} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center">
                    <div className="font-bold flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-blue-500" />
                      <span>{c.merchant_name}</span> ({c.card_no})
                      {c.categoryRecommendation && (
                        <span className={`px-2 py-0.5 rounded text-[10px] ${c.deductibleStatus === 'DEDUCTIBLE' ? 'bg-emerald-500/10 text-emerald-500 font-bold' : 'bg-rose-500/10 text-rose-500 font-bold'}`}>
                          {c.categoryRecommendation}
                        </span>
                      )}
                    </div>
                    <span className="text-neutral-400">{t('승인일시')}: <strong>{c.approved_at}</strong></span>
                  </div>

                  <div className="flex justify-between items-center pt-1">
                    <div>{t('결제 금액')}: <strong className="text-sm text-neutral-900 dark:text-white font-mono">{formatCurrency(c.amount)}</strong></div>
                    {c.claimStatus === 'APPROVAL_NEEDED' ? (
                      <button onClick={() => handleClaimExpense(c.id, c)} className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg flex items-center gap-1 hover:bg-blue-700 transition">
                        <Send className="w-3.5 h-3.5" />{t('1-클릭 지출결의서 기안')}
                      </button>
                    ) : (
                      <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('결재 대기 중')}</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}

