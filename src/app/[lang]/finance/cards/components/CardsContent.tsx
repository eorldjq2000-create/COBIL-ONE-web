'use client';

import React, { useState, useEffect, useCallback } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, AlertCircle, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';
import { ApiFallbackView } from '@/components/common/ApiFallbackView';
import { CardTransactionCard } from '../CardTransactionCard';
import { CodefCardPanel } from './CodefCardPanel';
import { useCodefCardConnection } from '@/hooks/finance/useCodefCardConnection';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface CardTransactionItem {
  id: string;
  card_no: string;
  approved_at: string;
  merchant_name: string;
  amount: number;
  deductibleStatus?: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  categoryRecommendation?: string;
  claimStatus?: 'APPROVAL_NEEDED' | 'APPROVAL_PENDING' | 'APPROVED';
  entryType?: string;
  fileObjectKey?: string;
  cancel_status?: 'NORMAL' | 'CANCELLED' | 'PARTIAL' | 'REJECTED';
  cancel_amount?: number;
}

export default function CardsContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { state: codefState, isLoading: codefLoading } = useCodefCardConnection();
  const [transactions, setTransactions] = useState<CardTransactionItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showFallbackUpload, setShowFallbackUpload] = useState<boolean>(false);

  const fetchCardTransactions = useCallback(async () => {
    if (!appUser?.company_code) { setTransactions([]); setLoading(false); return; }
    setLoading(true);
    try {
      const res = await v2AuthFetch('/api/v2/r/card-transactions?limit=100', {
        headers: { 'x-company-id': appUser.company_code },
      });
      if (!res.ok) { setTransactions([]); return; }
      const json = await res.json();
      const rows = json.rows || json.items || [];
      const docs: CardTransactionItem[] = rows.map((data: any) => {
        const merchant = data.merchant_name || '';
        const isDeductible = !merchant.includes('스타벅스') && !merchant.includes('김밥천국');
        return {
          id: data.id,
          card_no: data.card_no || data.masked_card_no || '9401-****-****-0000',
          approved_at: data.approved_at || new Date().toISOString().replace('T', ' ').substring(0, 19),
          merchant_name: merchant || '일반 가맹점',
          amount: Number(data.amount_krw || data.amount || 0),
          deductibleStatus: data.deductibleStatus || (isDeductible ? 'DEDUCTIBLE' : 'NON_DEDUCTIBLE'),
          categoryRecommendation: data.categoryRecommendation || (isDeductible ? '복리후생비' : '사적경비'),
          claimStatus: data.claimStatus || (data.status === 'CLAIMED' ? 'APPROVAL_PENDING' : 'APPROVAL_NEEDED'),
          entryType: data.entryType,
          fileObjectKey: data.fileObjectKey,
          cancel_status: data.cancel_status,
          cancel_amount: data.cancel_amount,
        };
      });
      setTransactions(docs);
    } catch (err) {
      console.error('CardTransactions fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => { fetchCardTransactions(); }, [fetchCardTransactions]);

  const handleClaimExpense = async (id: string, item: CardTransactionItem) => {
    try {
      const res = await v2AuthFetch('/api/v2/engines/approval/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-company-id': appUser?.company_code || '' },
        body: JSON.stringify({ document_type: 'EXPENSE_CLAIM', title: item.merchant_name, amount_krw: item.amount, source_id: id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('지출결의서 기안에 실패했습니다.'));
      setTransactions((prev) => prev.map((c) => (c.id === id ? { ...c, claimStatus: 'APPROVAL_PENDING' } : c)));
      toast.success(t(`[${item.merchant_name}] 지출결의서 Draft 기안이 전자결재 시스템에 생성되었습니다.`));
    } catch (err: any) {
      toast.error(err.message || t('지출결의서 기안에 실패했습니다.'));
    }
  };

  const handleFileUpload = async (file: File, selectedProvider: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', selectedProvider);
    formData.append('channelType', 'MANUAL_CARD');
    const res = await v2AuthFetch('/api/v2/finance/bank-cards', {
      method: 'POST',
      headers: { 'x-company-id': appUser?.company_code || '' },
      body: formData,
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || '카드 명세서 업로드 실패');
    toast.success(t(`${selectedProvider} 카드 명세서 수동 업로드 완료 (WORM 감사 보존)`));
    await fetchCardTransactions();
  };

  const isCodefDisabled = !codefLoading && (!codefState || !codefState.enabled || codefState.killSwitchOn);

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-5 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('법인카드 지출결재 기안 & 계정과목 자동 매핑')}</h1>
              <p className="text-xs text-neutral-400">{t('가맹점 자동 분류 및 1-클릭 전자결재 지출결의서 기안 연동')}</p>
            </div>
          </div>
          <button onClick={() => setShowFallbackUpload(!showFallbackUpload)} className="px-3 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition">
            <UploadCloud className="w-4 h-4 text-neutral-500" />
            {showFallbackUpload ? t('업로드 창 닫기') : t('엑셀 수동 업로드')}
          </button>
        </header>

        <CodefCardPanel />

        {(isCodefDisabled || showFallbackUpload) && (
          <div className="flex justify-center pt-2">
            <ApiFallbackView
              title={t('법인카드 카드사 명세서 수동 업로드 폴백')}
              description={t('사용 중인 카드사 포털에서 거래명세서(Excel/CSV)를 다운로드하여 아래에 수동으로 업로드하십시오.')}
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
        )}

        <div className="space-y-3 text-xs pt-1">
          <div className="flex items-center justify-between text-neutral-500 px-1 font-semibold">
            <span>{t('카드 승인 내역')} ({transactions.length}{t('건')})</span>
          </div>
          {loading ? (
            <div className="p-8 text-center text-sm text-neutral-400 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">
              {t('데이터 로딩 중...')}
            </div>
          ) : transactions.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
              <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('등록된 법인카드 거래 내역이 없습니다.')}</p>
            </div>
          ) : (
            transactions.map((c) => (
              <CardTransactionCard key={c.id} transaction={c} onClaimExpense={handleClaimExpense} />
            ))
          )}
        </div>
      </div>
    </SubscriptionGuard>
  );
}
