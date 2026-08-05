"use client";

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Cpu, Play, ShoppingCart, AlertCircle, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';
import { ExplodedMaterial } from '@/lib/mrp/bomExplosionEngine';

export default function ProductionMRPPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [targetQty, setTargetQty] = useState<number>(500);
  const [materials, setMaterials] = useState<ExplodedMaterial[]>([]);
  const [totalCost, setTotalCost] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  const handleRunMRP = async () => {
    if (targetQty <= 0) {
      toast.error(t('유효한 목표 수량을 입력하세요.'));
      return;
    }

    setLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/mrp/explode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ targetOrderQty: targetQty })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('MRP 연산 실패'));
      }

      setMaterials(data.materials || []);
      setTotalCost(data.totalEstimatedCost || 0);
      toast.success(t('MRP II 자재 소요량 전개가 완료되었습니다.'));
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('MRP 연산 중 오류 발생'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center gap-3">
          <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('엔터프라이즈 MRP II 자재 자동 전개 엔진')}</h1>
            <p className="text-xs text-neutral-400">{t('목표 생산 수량 기반 하위 N-Level BOM 수직 계산 및 부족 자재 자동 발주 연동')}</p>
          </div>
        </header>

        {/* 연산 콘솔 바 */}
        <div className="p-6 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-indigo-500/10 text-indigo-500 rounded-xl">
                <Cpu className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-sm">{t('목표 완제품 생산 계획 수량 설정')}</h3>
                <p className="text-xs text-slate-400">{t('지정된 수량에 맞춰 BOM 트리 전체 자재의 부족 수량을 산출합니다.')}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <input
                type="number"
                value={targetQty}
                onChange={(e) => setTargetQty(Number(e.target.value))}
                className="w-32 py-2 px-3 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 rounded-xl text-center font-bold text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                onClick={handleRunMRP}
                disabled={loading}
                className="py-2.5 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2 disabled:opacity-50"
              >
                <Play className="w-4 h-4 fill-white" />
                {loading ? t('BOM 전개 연산 중...') : t('MRP II 전개 실행')}
              </button>
            </div>
          </div>
        </div>

        {/* 결과 집계 요약 및 자재 수량 테이블 */}
        {materials.length > 0 && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-base font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-emerald-500" />
                {t('부족 자재 산출 및 구매 발주 필요 내역')}
              </h2>
              <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {t('예상 총 발주 비용')}: ₩{totalCost.toLocaleString()}
              </span>
            </div>

            <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 dark:bg-neutral-800/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-800">
                  <tr>
                    <th className="p-3.5">{t('자재명')}</th>
                    <th className="p-3.5">{t('총 소요 수량(Gross)')}</th>
                    <th className="p-3.5">{t('현재 보유 재고')}</th>
                    <th className="p-3.5">{t('부족 발주 수량(Net)')}</th>
                    <th className="p-3.5">{t('단가')}</th>
                    <th className="p-3.5">{t('예상 비용')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-neutral-800">
                  {materials.map((m) => (
                    <tr key={m.itemId} className="hover:bg-slate-50 dark:hover:bg-neutral-850">
                      <td className="p-3.5 font-medium text-slate-800 dark:text-white">{m.itemName}</td>
                      <td className="p-3.5 text-slate-600 dark:text-neutral-400">{m.grossRequiredQty.toLocaleString()}{t('개')}</td>
                      <td className="p-3.5 text-slate-600 dark:text-neutral-400">{m.currentStockQty.toLocaleString()}{t('개')}</td>
                      <td className="p-3.5 font-bold">
                        <span className={m.netRequiredQty > 0 ? 'text-rose-500' : 'text-emerald-500'}>
                          {m.netRequiredQty.toLocaleString()}{t('개')}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-500">₩{m.unitPrice.toLocaleString()}</td>
                      <td className="p-3.5 font-semibold text-slate-800 dark:text-white">₩{m.estimatedCost.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
