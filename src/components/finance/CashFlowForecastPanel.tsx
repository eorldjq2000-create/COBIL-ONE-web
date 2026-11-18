"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle, AlertTriangle, RefreshCw, HelpCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { v2AuthFetch } from "@/lib/v2/authFetch";

interface DailyProj {
  dayIndex: number; date: string; inflow: number; outflow: number; netChange: number; closingBalance: number;
}
interface ForecastResponse {
  forecast: {
    initialCash: number; days30Balance: number; days60Balance: number; days90Balance: number;
    minProjectedBalance: number; minBalanceDate: string; isShortageRisk: boolean; shortageAmount: number;
    dailyProjections: DailyProj[]; summary: string;
  };
  initialCashMissing: boolean; overdueInflow: number; overdueOutflow: number;
}

export function CashFlowForecastPanel() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [days, setDays] = useState<30 | 60 | 90>(90);
  const [arDays, setArDays] = useState<number>(30);
  const [apDays, setApDays] = useState<number>(30);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<boolean>(false);
  const [data, setData] = useState<ForecastResponse | null>(null);

  const loadData = useCallback(async (d: 30 | 60 | 90, ar: number, ap: number) => {
    setLoading(true); setError(false);
    try {
      let loaded = false;
      try {
        const v2Headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (appUser?.company_code) v2Headers['x-company-id'] = appUser.company_code;
        const v2Res = await v2AuthFetch('/api/v2/finance/treasury?kind=FORECAST', { headers: v2Headers });
        if (v2Res.ok) {
          const v2Json = await v2Res.json();
          if (Array.isArray(v2Json.timeline) && v2Json.timeline.length > 0) {
            const initCash = Number(v2Json.initial_balance || 0);
            let runBal = initCash; let minBal = initCash; let minDate = v2Json.as_of_date || '';
            const proj: DailyProj[] = v2Json.timeline.map((row: any, idx: number) => {
              const amt = Number(row.amount_krw || 0);
              const inAmt = row.direction === 'IN' ? amt : 0; const outAmt = row.direction === 'OUT' ? amt : 0;
              runBal += inAmt - outAmt;
              if (runBal < minBal) { minBal = runBal; minDate = row.flow_date; }
              return { dayIndex: idx + 1, date: row.flow_date, inflow: inAmt, outflow: outAmt, netChange: inAmt - outAmt, closingBalance: runBal };
            });
            setData({
              forecast: {
                initialCash: initCash,
                days30Balance: proj.find(p => p.dayIndex >= 30)?.closingBalance ?? runBal,
                days60Balance: proj.find(p => p.dayIndex >= 60)?.closingBalance ?? runBal,
                days90Balance: proj.find(p => p.dayIndex >= 90)?.closingBalance ?? runBal,
                minProjectedBalance: minBal, minBalanceDate: minDate,
                isShortageRisk: minBal < 0, shortageAmount: minBal < 0 ? Math.abs(minBal) : 0,
                dailyProjections: proj, summary: 'v2 Treasury forecast',
              },
              initialCashMissing: initCash === 0, overdueInflow: 0, overdueOutflow: 0,
            });
            loaded = true;
          }
        }
      } catch { /* proceed to fallback */ }
      if (!loaded) {
        const res = await fetch(`/api/finance/cash-flow/forecast?days=${d}&arDays=${ar}&apDays=${ap}`);
        if (!res.ok) throw new Error();
        setData(await res.json());
      }
    } catch { setError(true); } finally { setLoading(false); }
  }, [appUser?.company_code]);

  useEffect(() => { loadData(days, arDays, apDays); }, [loadData, days, arDays, apDays]);

  const changed = (data?.forecast?.dailyProjections || []).filter((p) => p.inflow !== 0 || p.outflow !== 0).slice(0, 30);
  const cards = [
    { title: t('30일 예상 잔액'), bal: data?.forecast?.days30Balance ?? 0 },
    { title: t('60일 예상 잔액'), bal: data?.forecast?.days60Balance ?? 0 },
    { title: t('90일 예상 잔액'), bal: data?.forecast?.days90Balance ?? 0 },
    { title: t('최저 예상 잔액'), bal: data?.forecast?.minProjectedBalance ?? 0, sub: data?.forecast?.minBalanceDate, alert: (data?.forecast?.minProjectedBalance ?? 0) < 0 },
  ];

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">{t('현금흐름 유동성 예측')}</h3>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">{t('가정')}</span>
          </div>
          <p className="text-xs text-neutral-500 mt-1 flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5 text-neutral-400" />{t('거래처별 결제 조건이 없어 일괄 가정을 씁니다.')}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-1">
            <span className="text-neutral-500">{t('회수 가정')}</span>
            <input type="number" min={0} max={180} value={arDays} onChange={(e) => setArDays(Math.max(0, Math.min(180, Number(e.target.value) || 0)))} className="w-16 px-2 py-1 border rounded bg-neutral-50 dark:bg-neutral-800 dark:border-neutral-700 text-right font-mono" />
            <span className="text-neutral-400">{t('일')}</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-neutral-500">{t('지급 가정')}</span>
            <input type="number" min={0} max={180} value={apDays} onChange={(e) => setApDays(Math.max(0, Math.min(180, Number(e.target.value) || 0)))} className="w-16 px-2 py-1 border rounded bg-neutral-50 dark:bg-neutral-800 dark:border-neutral-700 text-right font-mono" />
            <span className="text-neutral-400">{t('일')}</span>
          </div>
          <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-700 p-0.5">
            {([30, 60, 90] as const).map((d) => (
              <button key={d} type="button" onClick={() => setDays(d)} className={`px-2.5 py-1 text-xs rounded-md font-bold transition ${days === d ? 'bg-blue-600 text-white' : 'text-neutral-600 dark:text-neutral-400'}`}>
                {d === 30 ? t('30일') : d === 60 ? t('60일') : t('90일')}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => loadData(days, arDays, apDays)} className="p-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition" title={t('새로고침')}>
            <RefreshCw className="w-3.5 h-3.5 text-neutral-600 dark:text-neutral-300" />
          </button>
        </div>
      </div>
      {loading && <div className="py-6 text-center text-xs text-neutral-400 animate-pulse">{t('데이터를 불러오는 중입니다...')}</div>}
      {error && !loading && <div className="py-4 text-center text-xs text-rose-500 font-bold">{t('예측 데이터를 불러오지 못했습니다.')}</div>}
      {!loading && !error && data && (
        <div className="space-y-4">
          {data.initialCashMissing && (
            <div className="p-3.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" /><span>{t('기초 현금 0원으로 계산됨 — 은행 계좌를 등록하세요')}</span>
            </div>
          )}
          {data.forecast?.isShortageRisk && (
            <div className="p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" /><span className="font-bold">{t('현금 부족 위험 감지')}</span>
                <span>({t('부족 예상액')}: <strong className="font-mono">{formatCurrency(data.forecast.shortageAmount)}</strong>)</span>
              </div>
              <span className="font-mono text-[11px]">{data.forecast.minBalanceDate}</span>
            </div>
          )}
          {(data.overdueInflow > 0 || data.overdueOutflow > 0) && (
            <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs flex flex-wrap gap-4">
              <span>{t('연체 채권(미수)')}: <strong className="text-emerald-600 font-mono">{formatCurrency(data.overdueInflow)}</strong></span>
              <span>{t('연체 채무(미지급)')}: <strong className="text-rose-600 font-mono">{formatCurrency(data.overdueOutflow)}</strong></span>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {cards.map((c, i) => (
              <Card key={i} className="bg-neutral-50/50 dark:bg-neutral-800/30">
                <CardHeader className="pb-1 p-3"><CardTitle className="text-xs text-neutral-500">{c.title}</CardTitle></CardHeader>
                <CardContent className="p-3 pt-0">
                  <div className={`text-base font-extrabold font-mono ${c.alert ? 'text-rose-600' : 'text-neutral-900 dark:text-white'}`}>{formatCurrency(c.bal)}</div>
                  {c.sub && <div className="text-[11px] text-neutral-400 font-mono">{c.sub}</div>}
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-400 font-extrabold uppercase">
                <tr className="border-b border-neutral-200 dark:border-neutral-800">
                  <th className="py-2 px-3">{t('일자')}</th><th className="py-2 px-3 text-right">{t('입금')}</th><th className="py-2 px-3 text-right">{t('출금')}</th>
                  <th className="py-2 px-3 text-right">{t('순변동')}</th><th className="py-2 px-3 text-right">{t('예상 잔액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                {changed.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-neutral-400 font-sans">{t('잔액 변동 예정 내역이 없습니다.')}</td></tr>
                ) : (
                  changed.map((p) => (
                    <tr key={p.date} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-2 px-3 text-neutral-500">{p.date}</td>
                      <td className="py-2 px-3 text-right text-emerald-600 font-bold">{p.inflow > 0 ? `+${formatCurrency(p.inflow)}` : '-'}</td>
                      <td className="py-2 px-3 text-right text-rose-600 font-bold">{p.outflow > 0 ? `-${formatCurrency(p.outflow)}` : '-'}</td>
                      <td className={`py-2 px-3 text-right font-bold ${p.netChange > 0 ? 'text-emerald-600' : p.netChange < 0 ? 'text-rose-600' : 'text-neutral-400'}`}>
                        {p.netChange > 0 ? `+${formatCurrency(p.netChange)}` : p.netChange < 0 ? `-${formatCurrency(Math.abs(p.netChange))}` : '0'}
                      </td>
                      <td className="py-2 px-3 text-right font-black text-neutral-900 dark:text-white">{formatCurrency(p.closingBalance)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default CashFlowForecastPanel;
