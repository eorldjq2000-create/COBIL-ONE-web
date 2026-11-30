'use client';

import { useState, useEffect, useCallback } from 'react';
import type { FixedAssetItem } from './fixedAssetRegister.logic';
import type { CreateFixedAssetInput } from '@/lib/finance/fixedAssets/fixedAsset.schema';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface SkippedDepreciationItem { asset: string; reason: string; month: string }
export interface DepreciationRunResult {
  success: boolean; totalProcessed: number; skipped: SkippedDepreciationItem[]; error?: string;
}

export function useFixedAssets() {
  const [assets, setAssets] = useState<FixedAssetItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAssets = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await v2AuthFetch('/api/v2/r/fixed-assets?limit=200', { headers: { 'Cache-Control': 'no-cache' } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '자산 목록을 불러오지 못했습니다.');
      const raw = Array.isArray(data.rows) ? data.rows : Array.isArray(data.items) ? data.items : [];
      const mapped: FixedAssetItem[] = raw.map((r: any) => ({
        id: r.id, asset_no: r.asset_no, name: r.name, category: r.category,
        acquired_at: r.acquired_on || r.acquired_at || '',
        cost: Number(r.acquisition_cost_krw || r.cost || 0),
        residual_value: Number(r.residual_value_krw || r.residual_value || 0),
        useful_life_years: Number(r.useful_life_months ? Math.floor(r.useful_life_months / 12) : r.useful_life_years || 5),
        method: r.depreciation_method || r.method || 'STRAIGHT_LINE',
        opening_accumulated: Number(r.opening_accumulated_depreciation_krw || r.opening_accumulated || 0),
        status: r.status || 'ACTIVE',
        ...r,
      }));
      setAssets(mapped);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAssets(); }, [fetchAssets]);

  const createAsset = useCallback(async (payload: CreateFixedAssetInput): Promise<{ success: boolean; error?: string }> => {
    if (submitting) return { success: false, error: '이미 처리 중입니다.' };
    setSubmitting(true);
    try {
      const res = await v2AuthFetch('/api/v2/r/fixed-assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          asset_no: (payload as any).asset_no || `FA-${Date.now()}`, name: payload.name, acquired_on: payload.acquired_at,
          acquisition_cost_krw: String(payload.cost),
          useful_life_months: Math.max(1, (payload.useful_life_years || 5) * 12),
          residual_value_krw: String(payload.residual_value || 0), depreciation_method: payload.method,
          opening_accumulated_depreciation_krw: String(payload.opening_accumulated || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || '자산 등록에 실패했습니다.' };
      await fetchAssets();
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : '요청 처리 실패' };
    } finally {
      setSubmitting(false);
    }
  }, [submitting, fetchAssets]);

  const disposeAsset = useCallback(async (
    id: string, payload: { date: string; proceeds: number; memo?: string | null }
  ): Promise<{ success: boolean; error?: string }> => {
    if (submitting) return { success: false, error: '이미 처리 중입니다.' };
    setSubmitting(true);
    try {
      const res = await v2AuthFetch('/api/v2/finance/assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          action: 'DISPOSE', fixed_asset_id: id, row_version: '1', disposal_date: payload.date,
          disposal_proceeds_krw: String(payload.proceeds || 0),
          asset_account_id: '00000000-0000-0000-0000-000000000000',
          accumulated_depreciation_account_id: '00000000-0000-0000-0000-000000000000',
          gain_loss_account_id: '00000000-0000-0000-0000-000000000000',
        }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error || '자산 처분에 실패했습니다.' };
      await fetchAssets();
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : '처분 요청 실패' };
    } finally {
      setSubmitting(false);
    }
  }, [submitting, fetchAssets]);

  const runDepreciation = useCallback(async (
    month: string, onProgress?: (info: { processed: number; remaining: number; skippedCount: number }) => void
  ): Promise<DepreciationRunResult> => {
    if (submitting) return { success: false, totalProcessed: 0, skipped: [], error: '이미 처리 중입니다.' };
    const validAssets = assets.filter((a) => typeof a?.id === 'string' && a.id.trim().length > 0);
    if (validAssets.length === 0) return { success: true, totalProcessed: 0, skipped: [] };
    setSubmitting(true);
    let totalProcessed = 0;
    const allSkipped: SkippedDepreciationItem[] = [];
    try {
      for (let i = 0; i < validAssets.length; i++) {
        const res = await v2AuthFetch('/api/v2/engines/depreciation/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ month, fixed_asset_id: validAssets[i].id }),
        });
        const data = await res.json();
        if (!res.ok) return { success: false, totalProcessed, skipped: allSkipped, error: data.error || '감가상각 실행 실패' };
        totalProcessed += Number(data.processed || 0);
        if (Array.isArray(data.skipped)) allSkipped.push(...data.skipped);
        onProgress?.({ processed: totalProcessed, remaining: validAssets.length - i - 1, skippedCount: allSkipped.length });
      }
      await fetchAssets();
      return { success: true, totalProcessed, skipped: allSkipped };
    } catch (err: unknown) {
      return { success: false, totalProcessed, skipped: allSkipped, error: err instanceof Error ? err.message : '감가상각 실행 중 네트워크 오류' };
    } finally {
      setSubmitting(false);
    }
  }, [submitting, assets, fetchAssets]);

  return { assets, loading, submitting, error, fetchAssets, createAsset, disposeAsset, runDepreciation };
}
