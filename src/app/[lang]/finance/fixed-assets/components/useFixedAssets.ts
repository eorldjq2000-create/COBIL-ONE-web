'use client';

import { useState, useEffect, useCallback } from 'react';
import type { FixedAssetItem } from './fixedAssetRegister.logic';
import type { CreateFixedAssetInput } from '@/lib/finance/fixedAssets/fixedAsset.schema';

export interface SkippedDepreciationItem {
  asset: string;
  reason: string;
  month: string;
}

export interface DepreciationRunResult {
  success: boolean;
  totalProcessed: number;
  skipped: SkippedDepreciationItem[];
  error?: string;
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
      const res = await fetch('/api/finance/fixed-assets', {
        headers: { 'Cache-Control': 'no-cache' },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '자산 목록을 불러오지 못했습니다.');
      }
      setAssets(Array.isArray(data.items) ? data.items : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '네트워크 오류가 발생했습니다.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  const createAsset = useCallback(
    async (payload: CreateFixedAssetInput): Promise<{ success: boolean; error?: string }> => {
      if (submitting) return { success: false, error: '이미 처리 중입니다.' };
      setSubmitting(true);
      try {
        const idempotencyKey = crypto.randomUUID();
        const res = await fetch('/api/finance/fixed-assets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'idempotency-key': idempotencyKey,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          return { success: false, error: data.error || '자산 등록에 실패했습니다.' };
        }
        await fetchAssets();
        return { success: true };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '요청 처리 실패';
        return { success: false, error: msg };
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, fetchAssets]
  );

  const disposeAsset = useCallback(
    async (
      id: string,
      payload: { date: string; proceeds: number; memo?: string | null }
    ): Promise<{ success: boolean; error?: string }> => {
      if (submitting) return { success: false, error: '이미 처리 중입니다.' };
      setSubmitting(true);
      try {
        const res = await fetch(`/api/finance/fixed-assets/${encodeURIComponent(id)}/dispose`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          return { success: false, error: data.error || '자산 처분에 실패했습니다.' };
        }
        await fetchAssets();
        return { success: true };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '처분 요청 실패';
        return { success: false, error: msg };
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, fetchAssets]
  );

  const runDepreciation = useCallback(
    async (
      month: string,
      onProgress?: (info: { processed: number; remaining: number; skippedCount: number }) => void
    ): Promise<DepreciationRunResult> => {
      if (submitting) return { success: false, totalProcessed: 0, skipped: [], error: '이미 처리 중입니다.' };
      setSubmitting(true);
      let totalProcessed = 0;
      const allSkipped: SkippedDepreciationItem[] = [];

      try {
        let remaining = 1;
        while (remaining > 0) {
          const res = await fetch('/api/finance/fixed-assets/depreciation/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ month }),
          });
          const data = await res.json();
          if (!res.ok) {
            return {
              success: false,
              totalProcessed,
              skipped: allSkipped,
              error: data.error || '감가상각 실행 실패',
            };
          }

          const processed = Number(data.processed || 0);
          remaining = Number(data.remaining || 0);
          totalProcessed += processed;

          if (Array.isArray(data.skipped)) {
            allSkipped.push(...data.skipped);
          }

          onProgress?.({
            processed: totalProcessed,
            remaining,
            skippedCount: allSkipped.length,
          });

          if (processed === 0 && remaining > 0) {
            break;
          }
        }

        await fetchAssets();
        return { success: true, totalProcessed, skipped: allSkipped };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '감가상각 실행 중 네트워크 오류';
        return { success: false, totalProcessed, skipped: allSkipped, error: msg };
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, fetchAssets]
  );

  return {
    assets,
    loading,
    submitting,
    error,
    fetchAssets,
    createAsset,
    disposeAsset,
    runDepreciation,
  };
}
