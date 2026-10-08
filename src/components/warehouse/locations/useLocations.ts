"use client";

import { useState, useEffect, useCallback } from 'react';
import type { LocationMaster, CreateLocationInput, UpdateLocationInput } from '@/lib/inventory/locations/locationTypes';

export function useLocations(warehouseId: string | null | undefined) {
  const [locations, setLocations] = useState<LocationMaster[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLocations = useCallback(async () => {
    if (!warehouseId) {
      setLocations([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/inventory/locations?warehouseId=${encodeURIComponent(warehouseId)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.code || json.error || 'LOAD_FAILED');
      }
      setLocations(json.data || []);
    } catch (err: any) {
      setError(err?.message || 'LOAD_FAILED');
    } finally {
      setLoading(false);
    }
  }, [warehouseId]);

  useEffect(() => {
    fetchLocations();
  }, [fetchLocations]);

  const addLocation = useCallback(async (input: Omit<CreateLocationInput, 'warehouse_id'>): Promise<{ ok: boolean; code?: string; error?: string }> => {
    if (!warehouseId) return { ok: false, error: 'NO_WAREHOUSE' };
    try {
      const res = await fetch('/api/inventory/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, warehouse_id: warehouseId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { ok: false, code: json.code, error: json.error };
      }
      await fetchLocations();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, code: 'NETWORK_ERROR', error: err?.message };
    }
  }, [warehouseId, fetchLocations]);

  const editLocation = useCallback(async (id: string, patch: UpdateLocationInput): Promise<{ ok: boolean; code?: string; error?: string }> => {
    try {
      const res = await fetch(`/api/inventory/locations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { ok: false, code: json.code, error: json.error };
      }
      await fetchLocations();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, code: 'NETWORK_ERROR', error: err?.message };
    }
  }, [fetchLocations]);

  const toggleLocationActive = useCallback(async (id: string, currentActive: boolean) => {
    return await editLocation(id, { is_active: !currentActive });
  }, [editLocation]);

  return {
    locations,
    loading,
    error,
    refresh: fetchLocations,
    addLocation,
    editLocation,
    toggleLocationActive,
  };
}
