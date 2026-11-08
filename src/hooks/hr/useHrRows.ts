'use client';

import { useCallback } from 'react';
import { z } from 'zod';
import { v2List, type V2ListParams } from '@/lib/v2/client';
import { useV2Query } from '@/hooks/v2/useV2Query';
import { useHrScope } from './useHrScope';

// 알 수 없는 키는 제거하고 실제 목록 열만 사용한다. 200행 이후도 끝까지 읽는다.
export const row = { id: z.uuid(), row_version: z.number().int().positive() };
export const employeeSchema = z.object({
  ...row, employee_no: z.string(), name: z.string(), member_id: z.uuid().nullable(),
  hired_on: z.string(), terminated_on: z.string().nullable(), status: z.string(),
});
export const cycleSchema = z.object({ ...row, name: z.string(), starts_on: z.string(), ends_on: z.string() });

export function useHrRows<T>(resource: string, schema: z.ZodType<T>, filters: V2ListParams['filters'] = {}, active = true) {
  const scope = useHrScope();
  const { companyId, branchId, enabled } = scope.context;
  const filtersKey = JSON.stringify(filters);
  const load = useCallback(async (signal: AbortSignal) => {
    const rows: T[] = [];
    for (let offset = 0; ; offset += 200) {
      const response = await v2List<unknown>(resource, { limit: 200, offset, filters: JSON.parse(filtersKey) },
        { signal, companyId, branchId });
      rows.push(...z.array(schema).parse(response.rows));
      if (response.rows.length < 200) return rows;
    }
  }, [resource, schema, filtersKey, companyId, branchId]);
  const query = useV2Query(load, enabled && active);
  return { ...query, loading: scope.loading || query.loading, error: scope.error || query.error,
    context: scope.context, memberId: scope.memberId };
}
