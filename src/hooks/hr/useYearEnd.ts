'use client';

import { useState } from 'react';
import { z } from 'zod';
import { v2Fetch } from '@/lib/v2/client';
import { row, useHrRows } from './useHrRows';

export interface YearEndSettlementItem {
  year: number; uid: string; employee_name: string; state: 'DRAFT' | 'CONFIRMED'; verified: boolean;
  warnings?: string[]; annual: Record<string, number | undefined>;
  computed: { determinedTax: number; determinedLocalTax: number; settlement: number; [key: string]: unknown };
  confirmed_at?: string; months?: string[]; monthsCount?: number;
}
const settlementSchema = z.object({ ...row, tax_year: z.number().int(), employee_id: z.uuid(),
  settlement_amount_krw: z.string().nullable(), status: z.string() });

export function useYearEnd(initialYear = new Date().getFullYear()) {
  const [year, setYear] = useState(initialYear);
  const [running, setRunning] = useState(false);
  const query = useHrRows('year-end-settlements', settlementSchema);

  const runSettlement = async (targetYear = year) => {
    if (!query.context.enabled) throw new Error('회사·지점을 선택하세요.');
    setRunning(true);
    try {
      await v2Fetch('/api/v2/engines/withholding/year-end/run', {
        method: 'POST',
        body: JSON.stringify({ tax_year: targetYear }),
        ...query.context,
      });
      await query.refetch();
    } finally {
      setRunning(false);
    }
  };

  return {
    year, setYear, settlements: (query.data ?? []).filter(item => item.tax_year === year),
    isLoading: query.loading, error: query.error, loadSettlements: query.refetch,
    running, runSettlement, context: query.context,
  };
}
