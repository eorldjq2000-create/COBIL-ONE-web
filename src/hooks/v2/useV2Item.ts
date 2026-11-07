'use client';

import { useCallback } from 'react';
import { resourcePath, v2Fetch } from '@/lib/v2/client';
import { useV2Query, type V2QueryContext } from './useV2Query';

export function useV2Item<T = unknown>(resource: string, id: string | null | undefined, context: V2QueryContext = {}) {
  const { companyId, branchId, lang, navigate, enabled = true } = context;
  const load = useCallback((signal: AbortSignal) => v2Fetch<T>(resourcePath(resource, id ?? ''), {
    signal, companyId, branchId, lang, navigate,
  }), [resource, id, companyId, branchId, lang, navigate]);
  return useV2Query(load, enabled && Boolean(id?.trim()));
}
