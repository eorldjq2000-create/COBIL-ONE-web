'use client';

import { useCallback } from 'react';
import { v2List, type V2ListParams } from '@/lib/v2/client';
import { useV2Query, type V2QueryContext } from './useV2Query';

export function useV2List<T = unknown>(resource: string, params: V2ListParams = {}, context: V2QueryContext = {}) {
  const paramsKey = JSON.stringify(params);
  const { companyId, branchId, lang, navigate, enabled = true } = context;
  const load = useCallback(async (signal: AbortSignal) => {
    const response = await v2List<T>(resource, JSON.parse(paramsKey), { signal, companyId, branchId, lang, navigate });
    return response.rows;
  }, [resource, paramsKey, companyId, branchId, lang, navigate]);
  return useV2Query(load, enabled);
}
