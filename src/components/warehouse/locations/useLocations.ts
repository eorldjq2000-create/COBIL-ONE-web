'use client';

import { useRef } from 'react';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useWarehouseScope } from '@/hooks/warehouse/useWarehouseScope';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import { locationCreate, locationUpdate, uuid } from '@/hooks/warehouse/v2Schemas';
import type { LocationRow } from '@/hooks/warehouse/v2Types';
import type { CreateLocationInput, UpdateLocationInput } from '@/lib/inventory/locations/locationTypes';

export function useLocations(warehouseId: string | null | undefined) {
  const scope = useWarehouseScope();
  const valid = uuid.safeParse(warehouseId).success;
  const rows = useWarehouseRows<LocationRow>('stock-locations', 'stock_location', { filters: { warehouse_id: warehouseId } }, valid);
  const mutation = useV2Mutation('stock-locations', scope);
  const busy = useRef(false);
  const addLocation = async (input: Omit<CreateLocationInput, 'warehouse_id'> & { location_type?: string }) => {
    const parsed = locationCreate.safeParse({ ...input, warehouse_id: warehouseId });
    if (!parsed.success || !scope.enabled || busy.current) return { ok: false, code: 'INVALID_REQUEST' };
    busy.current = true;
    try {
      await mutation.mutate(parsed.data);
      await rows.refetch();
      return { ok: true };
    } catch { return { ok: false, code: 'SAVE_FAILED' }; }
    finally { busy.current = false; }
  };
  const editLocation = async (id: string, patch: UpdateLocationInput & { location_type?: string }) => {
    const row = rows.data?.find(candidate => candidate.id === id && candidate.warehouse_id === warehouseId);
    const parsed = locationUpdate.safeParse({ ...patch, row_version: row?.row_version });
    if (!row || !parsed.success || !scope.enabled || busy.current) return { ok: false, code: 'INVALID_REQUEST' };
    busy.current = true;
    try {
      await mutation.mutate(parsed.data, { id, method: 'PATCH' });
      await rows.refetch();
      return { ok: true };
    } catch { return { ok: false, code: 'SAVE_FAILED' }; }
    finally { busy.current = false; }
  };
  return {
    // 기본 목록은 cancelled_at IS NULL인 행만 반환한다. 레거시 선택기의 사용 중 필드를 보존한다.
    locations: (rows.data ?? []).map(row => ({ ...row, is_active: true })),
    loading: rows.loading, error: rows.error ? 'LOAD_FAILED' : warehouseId && !valid ? 'INVALID_WAREHOUSE' : null,
    refresh: rows.refetch, addLocation, editLocation,
    toggleLocationActive: async (_id: string, _current: boolean) => ({ ok: false, code: 'PREPARING' }),
  };
}
