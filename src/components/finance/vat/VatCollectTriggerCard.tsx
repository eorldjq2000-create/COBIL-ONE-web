'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Download, CreditCard, ExternalLink, AlertCircle, CheckCircle2, Loader2, Lock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { isIntegrationEnabled, isLocalInstallMode } from '@/lib/local/localMode';

interface VatCollectTriggerCardProps {
  quarter: string;
  isApiConnected: boolean | null;
  onRefresh?: () => void;
}

export function VatCollectTriggerCard({ quarter, isApiConnected, onRefresh }: VatCollectTriggerCardProps) {
  const { t } = useLanguage();
  const isIntegrationLocked = isLocalInstallMode() && !isIntegrationEnabled('popbill_tax_invoice');
  const [certInfo, setCertInfo] = useState<{ registered?: boolean; popupUrl?: string } | null>(null);
  const [loadingCert, setLoadingCert] = useState(false);
  const [isCollectingSales, setIsCollectingSales] = useState(false);
  const [isCollectingPurchase, setIsCollectingPurchase] = useState(false);
  const [isSummarizingCard, setIsSummarizingCard] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const checkCertificate = useCallback(async () => {
    if (isIntegrationLocked || !isApiConnected) return;
    setLoadingCert(true);
    try {
      const res = await fetch('/api/finance/vat/hometax/certificate');
      if (res.ok) {
        const data = await res.json();
        setCertInfo({ registered: data.registered, popupUrl: data.popupUrl });
      }
    } catch {
      setCertInfo(null);
    } finally {
      setLoadingCert(false);
    }
  }, [isApiConnected, isIntegrationLocked]);

  useEffect(() => {
    checkCertificate();
  }, [checkCertificate]);

  const handleCollect = async (kind: 'SALES' | 'PURCHASE') => {
    if (isIntegrationLocked) {
      toast.info(t('local.integrations.firstLaunchLocked'));
      return;
    }
    const isSales = kind === 'SALES';
    if (isSales) setIsCollectingSales(true);
    else setIsCollectingPurchase(true);

    try {
      const res = await fetch('/api/finance/vat/hometax/collect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, quarter }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.code === 'HOMETAX_CERT_REQUIRED') {
        toast.error(t('팝빌에 홈택스 인증서 등록이 필요합니다.'));
        if (data.url) window.open(data.url, '_blank', 'width=800,height=600');
        return;
      }
      if (!res.ok) {
        toast.error(t('수집 실패 또는 권한이 없습니다.'));
        return;
      }
      toast.success(isSales ? t('매출 세금계산서 수집 완료') : t('매입 세금계산서 수집 완료'));
      const numFmt = new Intl.NumberFormat('ko-KR');
      const countStr = numFmt.format(data.inserted ?? 0);
      const dupStr = numFmt.format(data.duplicates ?? 0);
      setLastResult(`${isSales ? t('매출') : t('매입')} ${countStr}${t('건')} (${t('이미 있음')} ${dupStr}${t('건')})`);
      if (onRefresh) onRefresh();
    } catch {
      toast.error(t('네트워크 통신 오류가 발생했습니다.'));
    } finally {
      if (isSales) setIsCollectingSales(false);
      else setIsCollectingPurchase(false);
    }
  };

  const handleCardSummary = async () => {
    if (isIntegrationLocked) {
      toast.info(t('local.integrations.firstLaunchLocked'));
      return;
    }
    setIsSummarizingCard(true);
    try {
      const res = await fetch('/api/finance/vat/card-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quarter }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(t('카드 매입 집계 중 오류가 발생했습니다.'));
        return;
      }
      const numFmt = new Intl.NumberFormat('ko-KR');
      const cardInserted = numFmt.format(data.inserted ?? 0);
      toast.success(t('카드 매입 합산이 성공적으로 반영되었습니다.'));
      setLastResult(`${t('카드 매입')} ${cardInserted}${t('건 반영')}`);
      if (onRefresh) onRefresh();
    } catch {
      toast.error(t('네트워크 통신 오류가 발생했습니다.'));
    } finally {
      setIsSummarizingCard(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <Download className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-bold text-neutral-900 dark:text-white">{t('자동 수집(팝빌 홈택스)')}</h2>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
          <CheckCircle2 className="w-4 h-4" />
          <span>{isApiConnected ? t('연결됨') : t('연결 필요')}</span>
        </div>
      </div>

      {isIntegrationLocked ? (
        <div className="p-3 bg-neutral-100 dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 rounded-xl flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 font-semibold">
          <Lock className="w-4 h-4 shrink-0" />
          <span>{t('local.integrations.firstLaunchLocked')}</span>
        </div>
      ) : (
      <>
      {isApiConnected && certInfo && certInfo.registered === false && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{t('팝빌에 홈택스 인증서 등록이 필요합니다.')}</span>
          </div>
          {certInfo.popupUrl && (
            <button
              type="button"
              onClick={() => window.open(certInfo.popupUrl, '_blank', 'width=800,height=600')}
              className="flex items-center gap-1 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t('등록하기')}</span>
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => handleCollect('SALES')}
          disabled={isCollectingSales || !isApiConnected || loadingCert}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50"
        >
          {isCollectingSales ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          <span>{t('매출 수집')}</span>
        </button>
        <button
          type="button"
          onClick={() => handleCollect('PURCHASE')}
          disabled={isCollectingPurchase || !isApiConnected || loadingCert}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50"
        >
          {isCollectingPurchase ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          <span>{t('매입 수집')}</span>
        </button>
        <button
          type="button"
          onClick={handleCardSummary}
          disabled={isSummarizingCard || !isApiConnected}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50"
        >
          {isSummarizingCard ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
          <span>{t('카드 매입 반영')}</span>
        </button>
      </div>
      </>
      )}

      {lastResult && (
        <div className="text-xs text-neutral-500 dark:text-neutral-400">
          {t('마지막 수집 결과')}: {lastResult}
        </div>
      )}
    </div>
  );
}
