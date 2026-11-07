"use client";

import { useEffect, useState, useCallback } from "react";
import { v2List } from "@/lib/v2/client";

export interface QualityInspectionRow {
  id: string;
  document_no: string;
  quality_spec_id: string;
  source_type: string;
  source_id: string;
  lot_id: string | null;
  status: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface NonconformanceRow {
  id: string;
  document_no: string;
  inspection_id: string | null;
  lot_id: string | null;
  description: string;
  status: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface QualityHoldRow {
  id: string;
  lot_id: string;
  reason: string;
  placed_at?: string;
  released_at?: string | null;
  released_by?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

/** 검사·NCR·LOT 보류 목록을 v2 자원에서 함께 읽는다. */
export function useQmsData() {
  const [inspections, setInspections] = useState<QualityInspectionRow[]>([]);
  const [ncrs, setNcrs] = useState<NonconformanceRow[]>([]);
  const [holds, setHolds] = useState<QualityHoldRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [holdsError, setHoldsError] = useState<boolean | 'forbidden' | 'unsubscribed'>(false);

  const fetchQmsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [inspRes, ncrRes, holdsRes] = await Promise.all([
        v2List<QualityInspectionRow>('quality-inspections', {}),
        v2List<NonconformanceRow>('nonconformances', {}),
        v2List<QualityHoldRow>('quality-holds', {}),
      ]);

      setInspections(inspRes.rows || []);
      setNcrs(ncrRes.rows || []);
      setHolds(holdsRes.rows || []);
      setHoldsError(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'QMS 데이터 로드에 실패했습니다.';
      setError(message);
      setHoldsError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQmsData();
  }, [fetchQmsData]);

  return { inspections, ncrs, holds, loading, error, holdsError, fetchQmsData };
}
