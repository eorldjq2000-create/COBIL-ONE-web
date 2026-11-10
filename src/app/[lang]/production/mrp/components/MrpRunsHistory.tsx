"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { History, RefreshCw, Clock, AlertTriangle, ArrowRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import { formatKstDateTime } from '@/lib/kst';
import { toast } from 'sonner';
import { MrpFlags, MrpMaterial } from './mrpView.logic';

export interface MrpRunSummary {
  runId: string; productId: string; qty: number; dueDate: string;
  totalEstimatedCost: number; unassignedVendorCount: number; ['createdAt']?: string;
}

export interface MrpRunDetail {
  runId: string; productId: string; qty: number; dueDate: string;
  totalEstimatedCost: number; materials: MrpMaterial[]; flags?: MrpFlags; cycleItems?: string[];
}

interface MrpRunsHistoryProps {
  onLoadRun: (detail: MrpRunDetail) => void;
  refreshKey?: number;
}

const formatNum = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

export default function MrpRunsHistory({ onLoadRun, refreshKey }: MrpRunsHistoryProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || 'COMP_A';
  const branchId = appUser?.branch || null;

  const [runs, setRuns] = useState<MrpRunSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingRunId, setLoadingRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchRuns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await v2Fetch<{ runs: Array<Record<string, any>> }>('/api/v2/engines/mrp', {
        companyId, branchId,
      });
      const runsList: MrpRunSummary[] = (data.runs || []).map((r) => ({
        runId: r.id,
        productId: r.mps_plan_id || '',
        qty: Number(r.requirement_count) || 0,
        dueDate: r.horizon_end || '',
        totalEstimatedCost: Number(r.total_estimated_cost_krw) || 0,
        unassignedVendorCount: 0,
        createdAt: r.basis_at,
      }));
      setRuns(runsList);
    } catch (err: any) {
      console.error(err);
      setError(t('실행 이력을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [companyId, branchId, t]);

  useEffect(() => {
    fetchRuns();
  }, [fetchRuns, refreshKey]);

  const handleRowClick = async (runId: string) => {
    if (loadingRunId) return;
    setLoadingRunId(runId);
    try {
      const data = await v2Fetch<{ run: Record<string, any>; requirements: Array<Record<string, any>> }>(
        `/api/v2/engines/mrp/${encodeURIComponent(runId)}`,
        { companyId, branchId }
      );
      const run = data.run;
      const materials: MrpMaterial[] = (data.requirements || []).map((req) => ({
        itemId: req.item_id,
        itemName: req.item_id,
        grossRequiredQty: Number(req.gross_quantity) || 0,
        currentStockQty: Number(req.available_quantity) || 0,
        safetyStockQty: Number(req.safety_stock_quantity) || 0,
        inFlightQty: Number(req.scheduled_receipt_quantity) || 0,
        netRequiredQty: Number(req.net_quantity) || 0,
        moqRoundedQty: Number(req.order_quantity) || Number(req.net_quantity) || 0,
        leadTimeDays: 0,
        suggestedOrderDate: req.order_date || req.requirement_date || '',
        unitPrice: Number(req.unit_cost_krw) || 0,
        estimatedCost: Number(req.estimated_cost_krw) || 0,
        depth: 1,
        vendorStatus: '확인됨',
      }));

      onLoadRun({
        runId: run.id || runId,
        productId: run.mps_plan_id || '',
        qty: Number(run.requirement_count) || 0,
        dueDate: run.horizon_end || '',
        totalEstimatedCost: Number(run.total_estimated_cost_krw) || 0,
        materials,
        flags: run.flags,
        cycleItems: run.cycleItems,
      });
      toast.success(t('실행 이력을 불러왔습니다.'));
    } catch (err: any) {
      console.error(err);
      toast.error(t('실행 이력 상세 조회 실패'));
    } finally {
      setLoadingRunId(null);
    }
  };

  return (
    <div className="p-6 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-indigo-500" />
          <h3 className="font-bold text-sm text-slate-800 dark:text-white">{t('최근 실행 이력')}</h3>
          <span className="text-xs text-neutral-400">({t('최근 20건')})</span>
        </div>
        <button onClick={fetchRuns} disabled={loading} className="p-1.5 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-lg text-neutral-500 transition disabled:opacity-50" title={t('새로고침')} aria-label={t('새로고침')}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && runs.length === 0 && (
        <div className="py-8 text-center text-xs text-neutral-400 flex items-center justify-center gap-2">
          <Clock className="w-4 h-4 animate-spin text-indigo-500" />
          <span>{t('실행 이력을 불러오는 중...')}</span>
        </div>
      )}

      {error && <div className="py-4 text-center text-xs text-rose-500 bg-rose-50 dark:bg-rose-950/20 rounded-xl">{error}</div>}

      {!loading && !error && runs.length === 0 && (
        <div className="py-8 text-center text-xs text-neutral-400">{t('최근 실행 이력이 없습니다.')}</div>
      )}

      {runs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead className="bg-slate-50 dark:bg-neutral-800/50 text-slate-600 dark:text-neutral-400 font-bold border-y border-slate-200 dark:border-neutral-800">
              <tr>
                <th className="p-2.5">{t('실행일시 (KST)')}</th>
                <th className="p-2.5">{t('제품 코드')}</th>
                <th className="p-2.5 text-right">{t('수량')}</th>
                <th className="p-2.5 text-center">{t('납기일')}</th>
                <th className="p-2.5 text-right">{t('예상 총 비용')}</th>
                <th className="p-2.5 text-center">{t('미지정 거래처')}</th>
                <th className="p-2.5 text-center">{t('불러오기')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
              {runs.map((r) => (
                <tr key={r.runId} onClick={() => handleRowClick(r.runId)} className="hover:bg-slate-50 dark:hover:bg-neutral-850 cursor-pointer transition">
                  <td className="p-2.5 font-mono text-slate-600 dark:text-neutral-400">{formatKstDateTime(r['createdAt']) || '-'}</td>
                  <td className="p-2.5 font-bold text-slate-800 dark:text-white font-mono">{r.productId}</td>
                  <td className="p-2.5 text-right font-mono text-slate-700 dark:text-neutral-300">{formatNum(r.qty)}{t('개')}</td>
                  <td className="p-2.5 text-center font-mono text-slate-500">{r.dueDate || '-'}</td>
                  <td className="p-2.5 text-right font-mono font-semibold text-slate-800 dark:text-white">{formatNum(r.totalEstimatedCost || 0)}{t('원')}</td>
                  <td className="p-2.5 text-center">
                    {r.unassignedVendorCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        <AlertTriangle className="w-3 h-3" />
                        {r.unassignedVendorCount}{t('건')}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-[11px]">-</span>
                    )}
                  </td>
                  <td className="p-2.5 text-center">
                    <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 font-bold hover:underline">
                      {loadingRunId === r.runId ? t('불러오는 중...') : t('불러오기')}
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
