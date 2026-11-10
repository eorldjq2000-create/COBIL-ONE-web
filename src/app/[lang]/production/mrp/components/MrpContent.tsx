"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useParams } from 'next/navigation';
import { ShoppingCart, Send, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';
import { useConfirm } from '@/components/common/confirm/useConfirm';
import MrpWarningsBanner from './MrpWarningsBanner';
import MrpRunsHistory, { MrpRunDetail } from './MrpRunsHistory';
import MrpCreateProductionOrderButton from './MrpCreateProductionOrderButton';
import MrpMaterialsTable from './MrpMaterialsTable';
import MrpTargetForm from './MrpTargetForm';
import { MrpFlags, MrpMaterial } from './mrpView.logic';

export default function MrpContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || 'COMP_A';
  const branchId = appUser?.branch || null;
  const confirm = useConfirm();
  const searchParams = useSearchParams();

  const linkedOrderNo = searchParams.get('orderNo');
  const linkedQty = searchParams.get('targetQty');
  const linkedDueDate = searchParams.get('dueDate');
  const linkedClientName = searchParams.get('clientName');
  const linkedProductId = searchParams.get('productId') || searchParams.get('product_id') || searchParams.get('bomId') || searchParams.get('mps_plan_id');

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
  const runMrpIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const genPoIdemRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => {
    if (linkedOrderNo && linkedQty) {
      toast.info(`수주 [${linkedOrderNo}](${linkedClientName || '거래처'}) 기반 생산 목표 수량이 자동 동기화되었습니다.`);
    }
  }, [linkedOrderNo, linkedQty, linkedClientName]);

  const handleRunMRP = async () => {
    if (targetQty <= 0) { toast.error(t('유효한 목표 수량을 입력하세요.')); return; }
    const trimmedId = selectedProductId.trim();
    if (!trimmedId) { toast.error(t('BOM을 선택하세요')); return; }

    setLoading(true);
    try {
      const method = 'POST', path = '/api/v2/engines/mrp/run', body = JSON.stringify({ mps_plan_id: trimmedId });
      const sig = JSON.stringify([method, path, body]);
      if (!runMrpIdemRef.current || runMrpIdemRef.current.sig !== sig) {
        runMrpIdemRef.current = { sig, key: crypto.randomUUID() };
      }
      const res = await v2Fetch<{ run: { id: string; mps_plan_id: string; total_estimated_cost_krw?: string } }>(path, {
        method, companyId, branchId, body, headers: { 'Idempotency-Key': runMrpIdemRef.current.key },
      });
      runMrpIdemRef.current = null;
      const newRunId = res.run?.id;
      setRunId(newRunId || null);

      if (newRunId) {
        try {
          const detailRes = await v2Fetch<{ run: Record<string, any>; requirements: Array<Record<string, any>> }>(
            `/api/v2/engines/mrp/${encodeURIComponent(newRunId)}`,
            { companyId, branchId }
          );
          const mats: MrpMaterial[] = (detailRes.requirements || []).map((req) => ({
            itemId: req.item_id, itemName: req.item_id,
            grossRequiredQty: Number(req.gross_quantity) || 0,
            currentStockQty: Number(req.available_quantity) || 0,
            safetyStockQty: Number(req.safety_stock_quantity) || 0,
            inFlightQty: Number(req.scheduled_receipt_quantity) || 0,
            netRequiredQty: Number(req.net_quantity) || 0,
            moqRoundedQty: Number(req.order_quantity) || Number(req.net_quantity) || 0,
            leadTimeDays: 0, suggestedOrderDate: req.order_date || req.requirement_date || '',
            unitPrice: Number(req.unit_cost_krw) || 0,
            estimatedCost: Number(req.estimated_cost_krw) || 0,
            depth: 1, vendorStatus: '확인됨',
          }));
          setMaterials(mats);
          setTotalCost(Number(detailRes.run?.total_estimated_cost_krw) || 0);
        } catch { /* detail fallback */ }
      }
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
    setMaterials(detail.materials || []); setTotalCost(detail.totalEstimatedCost || 0);
    setFlags(detail.flags || null); setCycleItems(detail.cycleItems || null); setRunId(detail.runId || null);
  };

  const handleGeneratePurchaseOrders = async () => {
    const needed = materials.filter(m => (m.moqRoundedQty || m.netRequiredQty) > 0);
    if (needed.length === 0) { toast.info('발주가 필요한 부족 자재가 없습니다.'); return; }
    if (!(await confirm({ message: t('부족 자재 {n}개 품목에 대해 협력사별 구매발주서(PO)를 일괄 자동 생성하시겠습니까?').replace('{n}', String(needed.length)) }))) {
      return;
    }
    setIsGeneratingPo(true);
    try {
      const payload = {
        mrp_run_id: runId,
        materials: needed.map(m => ({
          item_id: m.itemId, quantity: String(m.moqRoundedQty || m.netRequiredQty),
          unit_price: String(m.unitPrice || '0'), supplier_id: m.preferredVendorId || null,
          required_on: m.suggestedOrderDate || null,
        })),
      };
      const method = 'POST', path = '/api/v2/production/mrp/generate-po', body = JSON.stringify(payload);
      const sig = JSON.stringify([method, path, body]);
      if (!genPoIdemRef.current || genPoIdemRef.current.sig !== sig) {
        genPoIdemRef.current = { sig, key: crypto.randomUUID() };
      }
      const data = await v2Fetch<{ created_po_count?: number; po_numbers?: string[] }>(path, {
        method, companyId, branchId, body, headers: { 'Idempotency-Key': genPoIdemRef.current.key },
      });
      genPoIdemRef.current = null;
      const count = data.created_po_count ?? 0;
      const docNos = (data.po_numbers || []).join(', ');
      toast.success(`총 ${count}건의 구매발주서가 성공적으로 자동 발행되었습니다! [${docNos}]`);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '구매발주서 생성 중 오류가 발생했습니다.');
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
      <MrpTargetForm
        selectedProductId={selectedProductId} setSelectedProductId={setSelectedProductId}
        targetDueDate={targetDueDate} setTargetDueDate={setTargetDueDate}
        targetQty={targetQty} setTargetQty={setTargetQty} loading={loading} onRun={handleRunMRP}
      />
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
                {t('예상 총 발주 비용 (MOQ 반영)')}: {totalCost.toLocaleString()}{t('원')}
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
          <MrpMaterialsTable materials={materials} />
        </div>
      )}
      <MrpRunsHistory onLoadRun={handleLoadRun} refreshKey={refreshKey} />
    </div>
  );
}
