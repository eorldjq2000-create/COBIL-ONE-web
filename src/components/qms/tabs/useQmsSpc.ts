"use client";

import { useState, useEffect, useCallback } from "react";
import { apiFetch } from "@/lib/apiClient";
import type { SpcPoint, SpcLimits, SpcSpecLines, SpcReason } from "@/lib/qms/spc";

export interface SpcApiResponse {
  success: boolean;
  points: SpcPoint[];
  limits: SpcLimits | null;
  spec: SpcSpecLines;
  reason: SpcReason | null;
  truncated: boolean;
}

export function useQmsSpc(
  specId: string | null,
  itemNo: number | null,
  from: string,
  to: string
) {
  const [data, setData] = useState<SpcApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSpc = useCallback(async () => {
    if (!specId || itemNo === null) {
      setData(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        specId,
        itemNo: String(itemNo),
      });
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const res = await apiFetch(`/api/qms/spc?${params.toString()}`);
      if (!res.ok) {
        throw new Error("관리도 데이터를 불러오지 못했습니다.");
      }
      const json = await res.json();
      if (!json.success) {
        throw new Error("관리도 데이터를 불러오지 못했습니다.");
      }
      setData(json);
    } catch {
      setError("관리도 데이터를 불러오지 못했습니다.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [specId, itemNo, from, to]);

  useEffect(() => {
    fetchSpc();
  }, [fetchSpc]);

  return {
    data,
    loading,
    error,
    reload: fetchSpc,
  };
}
