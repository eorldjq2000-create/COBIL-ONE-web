import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toKstDateString } from '@/lib/kst';

export interface RoutingStep {
  id?: string;
  stepNumber: number;
  stationName: string;
  item: string;
  totalQty: number;
  completedQty: number;
  reworkQty?: number;
  scrapQty?: number;
  yieldRate?: number;
  lastWorker?: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}

function mapOpToStep(op: any, index: number, routingMap: Map<string, any>, t: (k: string) => string): RoutingStep {
  const routing = routingMap.get(op.routing_id);
  const completed = Number(op.completed_qty || 0);
  const scrap = Number(op.scrap_qty || 0);
  const totalDone = completed + scrap;
  const yieldRate = op.yield_rate !== undefined ? Number(op.yield_rate) : (totalDone > 0 ? Math.round((completed / totalDone) * 100) : 100);
  return {
    id: op.id,
    stepNumber: op.sequence_no || index + 1,
    stationName: op.operation_code || `공정 ${index + 1}`,
    item: routing?.code || op.item || t('표준 공정품'),
    totalQty: Number(op.total_qty || 100),
    completedQty: completed,
    reworkQty: Number(op.rework_qty || 0),
    scrapQty: scrap,
    yieldRate,
    lastWorker: op.last_worker || t('작업자'),
    status: op.status || (completed > 0 ? 'IN_PROGRESS' : 'PENDING'),
  };
}

export function useProductionRouting() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [steps, setSteps] = useState<RoutingStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchRoutings = useCallback(async () => {
    if (!appUser?.company_code) { setLoading(false); return; }
    try {
      const headers = { 'x-company-id': appUser.company_code };
      const [rRes, oRes] = await Promise.all([
        apiFetch('/api/v2/r/routings?limit=100', { headers }),
        apiFetch('/api/v2/r/routing-operations?limit=100', { headers }),
      ]);
      if (!rRes.ok || !oRes.ok) throw new Error(t('데이터를 불러오지 못했습니다'));
      const [rData, oData] = await Promise.all([rRes.json(), oRes.json()]);
      const rMap = new Map<string, any>((rData.rows || []).map((r: any) => [String(r.id), r]));
      const ops = oData.rows || [];
      if (ops.length > 0) {
        setSteps(ops.map((op: any, i: number) => mapOpToStep(op, i, rMap, t)).sort((a: any, b: any) => a.stepNumber - b.stepNumber));
      } else {
        setSteps((rData.rows || []).map((r: any, idx: number) => ({
          id: r.id, stepNumber: idx + 1, stationName: r.code || `공정 ${idx + 1}`,
          item: r.item_id || t('표준 공정품'), totalQty: 100, completedQty: 0, reworkQty: 0, scrapQty: 0, yieldRate: 100, status: 'PENDING',
        })));
      }
    } catch (err: any) {
      console.error('[useProductionRouting] Fetch error:', err);
      toast.error(t('데이터를 불러오지 못했습니다'));
    } finally { setLoading(false); }
  }, [appUser?.company_code, apiFetch, t]);

  useEffect(() => { fetchRoutings(); }, [fetchRoutings]);

  const recordWorkResult = async (params: {
    stepId: string; goodQty: number; reworkQty?: number; scrapQty?: number; workerName?: string; memo?: string;
    productionOrderId?: string; orderRowVersion?: number | string; itemId?: string; warehouseId?: string; locationId?: string;
  }) => {
    if (!appUser?.company_code) return;
    const total = (params.goodQty || 0) + (params.reworkQty || 0) + (params.scrapQty || 0);
    if (total <= 0) { toast.error(t('최소 1개 이상의 실적 수량을 입력하세요.')); return; }
    setIsSubmitting(true);
    try {
      const headers = { 'x-company-id': appUser.company_code };
      let order: any = null;
      let loc: any = null;
      if (!params.productionOrderId || !params.itemId || !params.warehouseId || !params.locationId) {
        const [oRes, lRes] = await Promise.all([
          apiFetch('/api/v2/r/production-orders?limit=20', { headers }).catch(() => null),
          apiFetch('/api/v2/r/stock-locations?limit=20', { headers }).catch(() => null),
        ]);
        const oData = oRes?.ok ? await oRes.json().catch(() => ({})) : {};
        const lData = lRes?.ok ? await lRes.json().catch(() => ({})) : {};
        const orders = Array.isArray(oData.rows) ? oData.rows : [];
        const locs = Array.isArray(lData.rows) ? lData.rows : [];
        order = orders.find((o: any) => o.status === 'IN_PROGRESS') ?? orders[0] ?? null;
        loc = locs[0] ?? null;
      }
      const res = await apiFetch('/api/v2/production/outputs', {
        method: 'POST',
        headers: { ...headers, 'Idempotency-Key': (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `idem-${Date.now()}` },
        body: JSON.stringify({
          action: 'record',
          id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `out-${Date.now()}`,
          production_order_id: params.productionOrderId || order?.id || params.stepId,
          order_row_version: params.orderRowVersion ?? order?.row_version ?? 1,
          item_id: params.itemId || order?.item_id,
          output_type: (params.scrapQty && params.scrapQty > 0 && !params.goodQty) ? 'SCRAP' : 'PRODUCT',
          warehouse_id: params.warehouseId || loc?.warehouse_id,
          location_id: params.locationId || loc?.id,
          lot_id: null,
          serial_id: null,
          quantity: String(params.goodQty || params.scrapQty || 1),
          occurred_on: toKstDateString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || data?.error || t('실적 등록 중 오류가 발생했습니다.'));
      setSteps(prev => prev.map(s => {
        if (s.id !== params.stepId) return s;
        const completed = (s.completedQty || 0) + (params.goodQty || 0);
        const scrap = (s.scrapQty || 0) + (params.scrapQty || 0);
        const done = completed + scrap;
        return {
          ...s, completedQty: completed, reworkQty: (s.reworkQty || 0) + (params.reworkQty || 0), scrapQty: scrap,
          yieldRate: done > 0 ? Math.round((completed / done) * 100) : 100, lastWorker: params.workerName || s.lastWorker,
          status: completed >= s.totalQty ? 'COMPLETED' : 'IN_PROGRESS',
        };
      }));
      toast.success(t('성공적으로 공정 실적이 등록되었습니다.'));
    } catch (err: any) {
      console.error('[recordWorkResult Error]:', err);
      toast.error(err.message || t('실적 등록 중 오류가 발생했습니다.'));
    } finally { setIsSubmitting(false); }
  };

  const advanceStep = async (stepId: string, moveQty: number) => recordWorkResult({ stepId, goodQty: moveQty, reworkQty: 0, scrapQty: 0 });

  return { steps, loading, isSubmitting, advanceStep, recordWorkResult, refresh: fetchRoutings };
}
