'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import type { InsuranceEvent } from '@/lib/hr/insurance/types';
import {
  type FilingBatchItem,
  type EventMark,
  type FilingBatchFilter,
  chunkIds,
} from '@/app/[lang]/hr/insurances/filing/filingBatch.logic';

export interface UseFilingBatchesReturn {
  items: FilingBatchItem[];
  total: number;
  truncated: boolean;
  marks: EventMark[];
  loading: boolean;
  error: string | null;
  filter: FilingBatchFilter;
  setFilter: (filter: FilingBatchFilter) => void;
  reload: () => Promise<void>;
}

export function useFilingBatches(
  events: InsuranceEvent[] = [],
  enabled = true
): UseFilingBatchesReturn {
  const [items, setItems] = useState<FilingBatchItem[]>([]);
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [marks, setMarks] = useState<EventMark[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilingBatchFilter>('IN_PROGRESS');

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const eventIdsKey = events.map((e) => e.id).join(',');

  const reload = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);

    try {
      const res = await apiFetch('/api/hr/filing/batches');
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const code = typeof errJson.code === 'string' ? errJson.code : 'LOAD_FAILED';
        if (mountedRef.current) setError(code);
        return;
      }
      const data = await res.json();
      if (!mountedRef.current) return;

      const loadedItems: FilingBatchItem[] = Array.isArray(data.items) ? data.items : [];
      setItems(loadedItems);
      setTotal(typeof data.total === 'number' ? data.total : loadedItems.length);
      setTruncated(Boolean(data.truncated));

      const validEventIds = events.map((e) => e.id).filter(Boolean);
      if (validEventIds.length === 0) {
        setMarks([]);
      } else {
        const chunks = chunkIds(validEventIds, 100);
        const accumulatedMarks: EventMark[] = [];
        for (const chunk of chunks) {
          const mRes = await apiFetch(`/api/hr/filing/batches?event_marks=${chunk.join(',')}`);
          if (!mRes.ok) {
            const mErr = await mRes.json().catch(() => ({}));
            const code = typeof mErr.code === 'string' ? mErr.code : 'LOAD_FAILED';
            if (mountedRef.current) setError(code);
            return;
          }
          const mData = await mRes.json();
          if (Array.isArray(mData.event_marks)) {
            accumulatedMarks.push(...mData.event_marks);
          }
        }
        if (!mountedRef.current) return;
        setMarks(accumulatedMarks);
      }
    } catch {
      if (mountedRef.current) {
        setError('LOAD_FAILED');
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, events]);

  useEffect(() => {
    if (enabled) {
      reload();
    }
  }, [enabled, eventIdsKey, reload]);

  return {
    items,
    total,
    truncated,
    marks,
    loading,
    error,
    filter,
    setFilter,
    reload,
  };
}
