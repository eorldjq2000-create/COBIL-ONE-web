'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck, Coins, Activity, Zap } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';

interface AiUsageData {
  balance: number;
  currentMonth: string;
  monthlyUsageByFeature: { summarize: number; ai_advanced: number; journal_ocr: number; card_ocr: number; total: number };
  recentLogs: Array<{ id: string; feature: string; tokens: number; uid?: string; userName: string; created_at: string | null; month: string; meta?: Record<string, string> | null }>;
  isCompanyWide: boolean;
}

export default function AiGovernanceContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  const [data, setData] = useState<AiUsageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    v2Fetch<AiUsageData | any>('/api/v2/ai/usage', { companyId: companyCode || undefined })
      .then((resData) => {
        if (!active || !resData) return;
        const normalized: AiUsageData = {
          balance: typeof resData.balance === 'number' ? resData.balance : 10000,
          currentMonth: resData.currentMonth || new Date().toISOString().slice(0, 7),
          monthlyUsageByFeature: resData.monthlyUsageByFeature || {
            summarize: 0, ai_advanced: 0, journal_ocr: 0, card_ocr: 0,
            total: Number(resData.total_input_tokens || 0) + Number(resData.total_output_tokens || 0),
          },
          recentLogs: Array.isArray(resData.recentLogs) ? resData.recentLogs : [],
          isCompanyWide: resData.isCompanyWide ?? true,
        };
        setData(normalized);
      })
      .catch((err) => console.error('Failed to load AI usage', err))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [companyCode]);

  const getFeatureLabel = (feature: string) => {
    const map: Record<string, string> = { summarize: t('스마트 요약'), ai_advanced: t('지능형 AI'), journal_ocr: t('영수증 전표 OCR'), card_ocr: t('명함 OCR') };
    return map[feature] || feature;
  };

  const formatNum = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

  const formatDate = (iso: string | null) => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
    } catch {
      return '-';
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
          <ArrowLeft className="w-6 h-6 text-gray-500" />
        </Link>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
            {t('AI 거버넌스 통합 관제소')}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {t('차세대 지능형 AI 할루시네이션(환각) 완전 통제 3계층 아키텍처')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-50 dark:bg-amber-950/40 text-amber-600 rounded-xl">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-gray-500">{t('AI 잔여 토큰')}</p>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {loading ? '-' : `${formatNum(data?.balance ?? 10000)} Tokens`}
            </p>
          </div>
        </div>

        <div className="p-5 bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 rounded-xl">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-gray-500">
              {t('이번 달 사용 토큰')} ({data?.currentMonth || '-'})
            </p>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {loading ? '-' : `${formatNum(data?.monthlyUsageByFeature.total ?? 0)} Tokens`}
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-neutral-200 mb-3 flex items-center gap-2">
          <Zap className="w-4 h-4 text-indigo-500" />
          {t('이번 달 기능별 사용량')}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          {[
            { label: t('스마트 요약'), val: data?.monthlyUsageByFeature.summarize ?? 0 },
            { label: t('지능형 AI'), val: data?.monthlyUsageByFeature.ai_advanced ?? 0 },
            { label: t('영수증 전표 OCR'), val: data?.monthlyUsageByFeature.journal_ocr ?? 0 },
            { label: t('명함 OCR'), val: data?.monthlyUsageByFeature.card_ocr ?? 0 },
          ].map((item, idx) => (
            <div key={idx} className="p-3 bg-gray-50 dark:bg-neutral-800/60 rounded-xl">
              <p className="text-xs text-gray-500">{item.label}</p>
              <p className="text-base font-bold text-gray-800 dark:text-white mt-1">
                {loading ? '-' : `${formatNum(item.val)} T`}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 dark:border-neutral-800 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-neutral-200">
            {t('최근 AI 사용 기록')}
          </h2>
          {data?.isCompanyWide && (
            <span className="text-xs px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 rounded-full font-medium">
              {t('전사 기록')}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-gray-400">{t('로딩 중...')}</div>
        ) : !data || data.recentLogs.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-500 dark:text-neutral-400">
            {t('아직 AI 사용 기록이 없습니다')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600 dark:text-neutral-300">
              <thead className="bg-gray-50 dark:bg-neutral-800/60 text-gray-500 border-b border-gray-100 dark:border-neutral-800">
                <tr>
                  <th className="py-2.5 px-4">{t('일시')}</th>
                  <th className="py-2.5 px-4">{t('기능')}</th>
                  <th className="py-2.5 px-4">{t('사용자')}</th>
                  <th className="py-2.5 px-4 text-right">{t('사용 토큰')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                {data.recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/40">
                    <td className="py-2.5 px-4">{formatDate(log.created_at)}</td>
                    <td className="py-2.5 px-4 font-medium">{getFeatureLabel(log.feature)}</td>
                    <td className="py-2.5 px-4">{log.userName}</td>
                    <td className={`py-2.5 px-4 text-right font-semibold ${log.tokens < 0 ? 'text-emerald-600' : 'text-gray-900 dark:text-white'}`}>
                      {log.tokens < 0 ? `+${Math.abs(log.tokens)} (${t('환불')})` : `${log.tokens} T`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
