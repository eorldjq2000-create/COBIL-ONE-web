"use client";

import { useState, useRef, useCallback } from 'react';
import { apiFetch } from '@/lib/apiClient';
import type { ScanResolveResult } from '@/lib/barcode/resolveScan';
import {
  mapScanResultToAction,
  shouldIgnoreDuplicateScan,
  sortAmbiguousItems,
  type ScanAction,
  type DebounceState,
} from './scanFlow.logic';

export interface UseUnifiedScanOptions {
  listId?: string;
  onScanSuccess?: (result: ScanResolveResult, action: ScanAction) => void;
  onScanError?: (error: string) => void;
}

export function useUnifiedScan(options: UseUnifiedScanOptions = {}) {
  const { listId, onScanSuccess, onScanError } = options;
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<ScanResolveResult | null>(null);
  const [action, setAction] = useState<ScanAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const debounceRef = useRef<DebounceState>({ lastCode: null, lastScanTime: 0 });

  const scan = useCallback(
    async (code: string): Promise<ScanResolveResult | null> => {
      if (!code || typeof code !== 'string') return null;

      // 진행 중 중복 호출 무시
      if (inFlightRef.current) {
        return null;
      }

      // 같은 코드 연속 스캔 디바운스 (1.5초)
      const now = Date.now();
      if (shouldIgnoreDuplicateScan(code, debounceRef.current, now)) {
        return null;
      }
      debounceRef.current = { lastCode: code, lastScanTime: now };

      inFlightRef.current = true;
      setIsProcessing(true);
      setError(null);

      try {
        const payload: { code: string; listId?: string } = { code };
        if (listId) {
          payload.listId = listId;
        }

        const res = await apiFetch('/api/inventory/scan-resolve', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const errMsg = (errData && errData.error) || `HTTP ${res.status}`;
          setError(errMsg);
          setAction('reject');
          onScanError?.(errMsg);
          return null;
        }

        const data = (await res.json()) as ScanResolveResult;

        if (data.status === 'AMBIGUOUS' && Array.isArray(data.items)) {
          data.items = sortAmbiguousItems(data.items, listId);
        }

        const nextAction = mapScanResultToAction(data);
        setResult(data);
        setAction(nextAction);
        onScanSuccess?.(data, nextAction);
        return data;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : 'Scan request failed';
        setError(errMsg);
        setAction('reject');
        onScanError?.(errMsg);
        return null;
      } finally {
        inFlightRef.current = false;
        setIsProcessing(false);
      }
    },
    [listId, onScanSuccess, onScanError]
  );

  const reset = useCallback(() => {
    setResult(null);
    setAction(null);
    setError(null);
    debounceRef.current = { lastCode: null, lastScanTime: 0 };
  }, []);

  return {
    scan,
    isProcessing,
    result,
    action,
    error,
    reset,
  };
}
