"use client";

import React, { useState, useEffect } from 'react';
import { useSearchParams, useParams } from 'next/navigation';
import { Cpu, Play, ShoppingCart, Calendar, Building, Send, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import MrpWarningsBanner from './MrpWarningsBanner';
import MrpRunsHistory, { MrpRunDetail } from './MrpRunsHistory';
import MrpCreateProductionOrderButton from './MrpCreateProductionOrderButton';
import { vendorLabel, poResultSummary, MrpFlags, MrpMaterial } from './mrpView.logic';

export default function MrpContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const searchParams = useSearchParams();

  const linkedOrderNo = searchParams.get('orderNo');
  const linkedQty = searchParams.get('targetQty');
  const linkedDueDate = searchParams.get('dueDate');
  const linkedClientName = searchParams.get('clientName');
  const linkedProductId = searchParams.get('productId') || searchParams.get('product_id') || searchParams.get('bomId');

  const [selectedProductId, setSelectedProductId] = useState<string>(linkedProductId || '');
  const [targetQty, setTargetQty] = useState<number>(linkedQty ? Number(linkedQty) : 500);
  const [targetDueDate, setTargetDueDate] = useState<string>(
    linkedDueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [materials, setMaterials] = useState<MrpMaterial[]>([]);
  const [totalCost, setTotalCost] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [isGeneratingPo, setIsGeneratingPo] = useState(false);
  const [flags, setFlags] = useState<MrpFlags | null>(null);
  const [cycleItems, setCycleItems] = useState<string[] | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState<number>(0);

  useEffect(() => {
    if (linkedOrderNo && linkedQty) {
      toast.info(`수주 [${linkedOrderNo}](${linkedClientName || '거래처'}) 기반 생산 목표 수량이 자동 동기화되었습니다.`);
    }
  }, [linkedOrderNo, linkedQty, linkedClientName]);

  const handleRunMRP = async () => {
    if (targetQty <= 0) {
      toast.error(t('유효한 목표 수량을 입력하세요.'));
      return;
    }
    if (!selectedProductId.trim()) {
      toast.error(t('BOM을 선택하세요'));
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch('/api/mrp/explode', {
        method: 'POST',
        body: JSON.stringify({ targetOrderQty: targetQty, targetDueDate, productId: selectedProductId.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('MRP 연산 실패'));

      setMaterials(data.materials || []);
      setTotalCost(data.totalEstimatedCost || 0);
      setFlags(data.flags || null);
      setCycleItems(data.cycleItems || null);
      setRunId(data.runId || null);
      setRefreshKey((prev) => prev + 1);
      toast.success(t('MRP II 자재 소요량 전개가 완료되었습니다. (리드타임 및 MOQ 반영)'));
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('MRP 연산 중 오류 발생'));
    } finally {
      setLoading(false);
    }
  };

  const handleLoadRun = (detail: MrpRunDetail) => {
    if (detail.productId) setSelectedProductId(detail.productId);
    if (detail.qty) setTargetQty(detail.qty);
    if (detail.dueDate) setTargetDueDate(detail.dueDate);
    setMaterials(detail.materials || []);
    setTotalCost(detail.totalEstimatedCost || 0);
    setFlags(detail.flags || null);
    setCycleItems(detail.cycleItems || null);
    setRunId(detail.runId || null);
  };

  const handleGeneratePurchaseOrders = async () => {
    const needed = materials.filter(m => (m.moqRoundedQty || m.netRequiredQty) > 0);
    if (needed.length === 0) {
      toast.info('발주가 필요한 부족 자재가 없습니다.');
      return;
    }
    if (!confirm(`부족 자재 ${needed.length}개 품목에 대해 협력사별 구매발주서(PO)를 일괄 자동 생성하시겠습니까?`)) {
      return;
    }

    setIsGeneratingPo(true);
    try {
      const res = await apiFetch('/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ materials })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`총 ${data.createdPoCount}건의 구매발주서가 성공적으로 자동 발행되었습니다! [${data.poNumbers.join(', ')}]`);
        const summary = poResultSummary(data);
        if (summary.excluded > 0) {
          const topExcluded = summary.excludedItems.slice(0, 5).join(', ');
          toast.warning(`${t('거래처가 확인되지 않은 자재')} ${summary.excluded}${t('건은 제외했습니다')}: ${topExcluded}`);
        }
      } else {
        toast.error(data.error || '발주서 생성 실패');
      }
    } catch (err) {
      console.error(err);
      toast.error('구매발주서 생성 중 오류가 발생했습니다.');
    } finally {
      setIsGeneratingPo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      <header className="flex items-center gap-3">
        <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold">{t('엔터프라이즈 Time-Phased MRP II 자재 자동 전개 엔진')}</h1>
          <p className="text-xs text-neutral-400">{t('목표 납기일 기준 리드타임 역산, 안전재고/WIP 감안 및 1클릭 구매발주(PO) 자동 연동')}</p>
        </div>
      </header>

      <div className="p-6 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-500/10 text-indigo-500 rounded-xl"><Cpu className="w-6 h-6" /></div>
            <div>
              <h3 className="font-bold text-sm">{t('목표 생산 수량 및 최종 납기일 설정')}</h3>
              <p className="text-xs text-slate-400">{t('지정된 납기일에 맞춰 자재별 조달 리드타임을 역산하여 발주일자를 자동 추천합니다.')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 px-3 py-1.5 rounded-xl text-xs font-semibold">
              <span>{t('제품 코드')}:</span>
              <input type="text" value={selectedProductId} onChange={(e) => setSelectedProductId(e.target.value)} placeholder={t('제품명 / 코드 검색...')} className="w-28 font-mono outline-none bg-transparent" />
            </div>
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 px-3 py-1.5 rounded-xl text-xs font-semibold">
              <Calendar className="w-4 h-4 text-neutral-400" />
              <span>{t('완제품 목표일')}:</span>
              <input type="date" value={targetDueDate} onChange={(e) => setTargetDueDate(e.target.value)} className="bg-transparent font-mono outline-none" />
            </div>
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 px-3 py-1.5 rounded-xl text-xs font-semibold">
              <span>{t('수량')}:</span>
              <input type="number" value={targetQty} onChange={(e) => setTargetQty(Number(e.target.value))} className="w-20 text-center font-bold font-mono outline-none bg-transparent" />
            </div>
            <button onClick={handleRunMRP} disabled={loading} className="py-2.5 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2 disabled:opacity-50">
              <Play className="w-4 h-4 fill-white" />
              {loading ? t('BOM 전개 연산 중...') : t('MRP II 전개 실행')}
            </button>
          </div>
        </div>
      </div>

      <MrpWarningsBanner flags={flags} cycleItems={cycleItems} />

      {materials.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-emerald-500" />
                {t('부족 자재 산출 및 발주 추천 리포트')}
              </h2>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {t('예상 총 발주 비용 (MOQ 반영)')}: ₩{totalCost.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <MrpCreateProductionOrderButton bomId={selectedProductId.trim()} quantity={targetQty} dueDate={targetDueDate} runId={runId} />
              <button onClick={handleGeneratePurchaseOrders} disabled={isGeneratingPo} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-2 transition-all disabled:opacity-50">
                <Send className="w-4 h-4" />
                {isGeneratingPo ? t('발주서 자동 생성 중...') : t('부족 자재 1클릭 일괄 구매발주(PO) 상신')}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-slate-100 dark:bg-neutral-800/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-800 font-bold">
                  <tr>
                    <th className="p-3.5">{t('자재명 / 기본 공급사')}</th>
                    <th className="p-3.5 text-right">{t('총 소요(Gross)')}</th>
                    <th className="p-3.5 text-right">{t('현재고 / 입고예정')}</th>
                    <th className="p-3.5 text-right">{t('순부족(Net)')}</th>
                    <th className="p-3.5 text-right text-indigo-600 dark:text-indigo-400">{t('MOQ발주수량')}</th>
                    <th className="p-3.5 text-center">{t('리드타임')}</th>
                    <th className="p-3.5 text-center">{t('발주 추천일')}</th>
                    <th className="p-3.5 text-right">{t('단가')}</th>
                    <th className="p-3.5 text-right">{t('예상 비용')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-neutral-800">
                  {materials.map((m) => {
                    const label = vendorLabel(m);
                    return (
                      <tr key={m.itemId} className="hover:bg-slate-50 dark:hover:bg-neutral-850">
                        <td className="p-3.5">
                          <div className="font-bold text-slate-800 dark:text-white">{m.itemName}</div>
                          <div className="text-[11px] text-neutral-400 font-normal flex items-center gap-1">
                            <Building className="w-3 h-3" />
                            {label.unassigned ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                {t('거래처 미지정')}
                              </span>
                            ) : (
                              <span>{label.text}</span>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5 text-right font-mono text-slate-600 dark:text-neutral-400">{m.grossRequiredQty.toLocaleString()}{t('개')}</td>
                        <td className="p-3.5 text-right font-mono text-slate-500">
                          {m.currentStockQty.toLocaleString()}{t('개')} <span className="text-[10px] text-blue-500">(+{m.inFlightQty || 0})</span>
                        </td>
                        <td className="p-3.5 text-right font-bold font-mono">
                          <span className={m.netRequiredQty > 0 ? 'text-rose-500' : 'text-emerald-500'}>{m.netRequiredQty.toLocaleString()}{t('개')}</span>
                        </td>
                        <td className="p-3.5 text-right font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
                          {(m.moqRoundedQty ?? m.netRequiredQty).toLocaleString()}{t('개')}
                        </td>
                        <td className="p-3.5 text-center font-mono">
                          <span>{m.leadTimeDays || 3}{t('일')}</span>
                          {m.leadTimeAssumed && (
                            <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400 font-normal">({t('추정')})</span>
                          )}
                        </td>
                        <td className="p-3.5 text-center font-mono font-bold text-blue-600 dark:text-blue-400">{m.suggestedOrderDate || '-'}</td>
                        <td className="p-3.5 text-right font-mono text-slate-500">₩{m.unitPrice.toLocaleString()}</td>
                        <td className="p-3.5 text-right font-mono font-bold text-slate-800 dark:text-white">₩{m.estimatedCost.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <MrpRunsHistory onLoadRun={handleLoadRun} refreshKey={refreshKey} />
    </div>
  );
}
