'use client';

import { useMemo } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useTradeContext } from './TradeV2Provider';
import { partyRow, parseRows } from './tradeV2.schemas';

export function useTradeParties(enabled = true) {
  const context = useTradeContext();
  const query = useV2List<unknown>('parties', { limit: 200 }, { ...context, enabled });
  useV2Realtime(enabled ? context.companyId : null, ['party'], query.refetch);
  const parsed = useMemo(() => {
    try { return { rows: parseRows(partyRow, query.data ?? []), invalid: false }; }
    catch { return { rows: [], invalid: true }; }
  }, [query.data]);
  return { ...query, rows: parsed.rows, failed: Boolean(query.error) || parsed.invalid };
}
