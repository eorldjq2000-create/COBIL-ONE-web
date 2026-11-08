'use client';

import { useCallback } from 'react';
import type { z } from 'zod';
import { useV2Query, type V2QueryContext } from '@/hooks/v2/useV2Query';
import { v2List, type V2ListParams } from '@/lib/v2/client';

// 합계에 쓰는 목록은 첫 200행에서 잘리지 않도록 모든 페이지를 확인한다.
export function useInventoryV2List<T extends { id: string }>(
  resource: string,
  schema: z.ZodType<T>,
  scope: { context: V2QueryContext; key: string },
  filters: V2ListParams['filters'] = {},
  enabled = true,
) {
  const { companyId, branchId } = scope.context;
  const filtersKey = JSON.stringify(filters);
  const scopeKey = scope.key;
  const load = useCallback(async (signal: AbortSignal) => {
    void scopeKey;
    const rows: T[] = [];
    const ids = new Set<string>();
    for (let offset = 0; ; offset += 200) {
      const page = await v2List(resource, { limit: 200, offset, filters: JSON.parse(filtersKey) },
        { companyId, branchId, signal });
      const parsed = schema.array().parse(page.rows);
      for (const row of parsed) {
        if (ids.has(row.id)) throw new Error('중복된 목록 응답입니다. 다시 조회하세요.');
        ids.add(row.id);
        rows.push(row);
      }
      if (parsed.length < 200) return rows;
    }
  }, [resource, schema, scopeKey, filtersKey, companyId, branchId]);
  return useV2Query(load, scope.context.enabled !== false && enabled);
}
