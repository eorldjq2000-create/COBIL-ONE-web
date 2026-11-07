"use client";

import { useState, useEffect, useCallback } from "react";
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
  _from: string,
  _to: string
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
      // v2 엔진에 SPC 엔드포인트 미구현 - 자원 보강 필요
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [specId, itemNo]);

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
