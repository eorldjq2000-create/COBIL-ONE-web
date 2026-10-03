"use client";

import { useState, useEffect, useCallback } from "react";
import { apiFetch } from "@/lib/apiClient";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";

export function useQmsSpecs(itemKey?: string, inspectionType?: string) {
  const [specs, setSpecs] = useState<QmsSpec[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSpecs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (itemKey) params.set("item_key", itemKey);
      if (inspectionType) params.set("inspection_type", inspectionType);

      const res = await apiFetch(`/api/qms/specs?${params.toString()}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "기준서 조회 실패");
      }
      const data = await res.json();
      setSpecs(data.items || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "기준서 로드 중 오류");
    } finally {
      setLoading(false);
    }
  }, [itemKey, inspectionType]);

  useEffect(() => {
    fetchSpecs();
  }, [fetchSpecs]);

  const deactivateSpec = async (specId: string) => {
    const res = await apiFetch("/api/qms/specs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ specId, active: false }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "기준서 비활성화 실패");
    }
    await fetchSpecs();
  };

  const saveSpec = async (payload: Partial<QmsSpec>) => {
    const res = await apiFetch("/api/qms/specs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "기준서 저장 실패");
      (err as { code?: string; active_spec_id?: string }).code = data.code;
      (err as { code?: string; active_spec_id?: string }).active_spec_id = data.active_spec_id;
      throw err;
    }
    await fetchSpecs();
    return data;
  };

  return { specs, loading, error, reload: fetchSpecs, deactivateSpec, saveSpec };
}
