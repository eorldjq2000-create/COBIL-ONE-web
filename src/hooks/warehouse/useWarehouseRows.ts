'use client';

import { useCallback } from 'react';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { v2List, type V2Context, type V2ListParams } from '@/lib/v2/client';
import { useWarehouseScope } from './useWarehouseScope';

// 이름 조인에 첫 페이지만 쓰면 재고 누락을 정상 상태처럼 표시하게 된다.
export async function readWarehouseRows<T>(resource: string, params: V2ListParams, context: V2Context, signal?: AbortSignal) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 200) {
    const page = await v2List<T>(resource, { ...params, limit: 200, offset }, { ...context, signal });
    rows.push(...page.rows);
    if (page.rows.length < 200) return rows;
    signal?.throwIfAborted();
  }
}

export function useWarehouseRows<T>(resource: string, resourceType: string, params: V2ListParams = {}, enabled = true) {
  const scope = useWarehouseScope();
  const paramsKey = JSON.stringify(params);
  const { companyId, branchId } = scope;
  const load = useCallback((signal: AbortSignal) => readWarehouseRows<T>(
    resource, JSON.parse(paramsKey), { companyId, branchId }, signal,
  ), [resource, paramsKey, companyId, branchId]);
  const query = useV2Query(load, scope.enabled && enabled);
  const realtimeError = useV2Realtime(scope.enabled && enabled ? companyId : null, [resourceType], query.refetch);
  return { ...query, error: scope.error ?? query.error, realtimeError, loading: scope.loading || query.loading };
}
