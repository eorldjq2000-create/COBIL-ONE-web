'use client';

import { useState } from 'react';
import type { InsuranceEvent } from '@/lib/hr/insurance/types';
import type { FilingBatchItem, EventMark, FilingBatchFilter } from '@/app/[lang]/hr/insurances/filing/filingBatch.logic';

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

export function useFilingBatches(_events: InsuranceEvent[] = [], _enabled = true): UseFilingBatchesReturn {
  const [filter, setFilter] = useState<FilingBatchFilter>('IN_PROGRESS');
  return { items: [], marks: [], total: 0, truncated: false, loading: false,
    error: '신고 묶음 준비 중 · 자원 보강이 필요합니다.', filter, setFilter,
    reload: async () => { throw new Error('HR_FILING_NOT_AVAILABLE'); } };
}
