"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { parseQmsList } from "./qmsDashboardData";

/** 검사·NCR·LOT 보류 목록을 함께 읽는다. 보류 목록은 권한·구독 오류를 따로 구분해 보여준다. */
export function useQmsData() {
  const [inspections, setInspections] = useState<any[]>([]);
  const [ncrs, setNcrs] = useState<any[]>([]);
  const [holds, setHolds] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [holdsError, setHoldsError] = useState<boolean | 'forbidden' | 'unsubscribed'>(false);

  const fetchQmsData = async () => {
    setLoading(true);
    try {
      const [inspRes, ncrRes, holdsRes] = await Promise.all([
        apiFetch("/api/qms/inspections"),
        apiFetch("/api/qms/ncrs"),
        apiFetch("/api/qms/lots/holds").catch(() => null),
      ]);

      if (inspRes.ok) {
        const data = await inspRes.json();
        setInspections(parseQmsList(data));
      }
      if (ncrRes.ok) {
        const data = await ncrRes.json();
        setNcrs(parseQmsList(data));
      }
      if (holdsRes && holdsRes.ok) {
        const data = await holdsRes.json();
        setHolds(parseQmsList(data));
        setHoldsError(false);
      } else {
        const d = holdsRes?.status === 403 ? await holdsRes.json().catch(() => null) : null;
        const e = d?.error;
        setHoldsError(e === '품질 권한이 없습니다.' ? 'forbidden' : typeof e === 'string' && /is not subscribed/.test(e) ? 'unsubscribed' : true);
      }
    } catch (err) {
      console.error("QMS data fetch failed", err);
      setHoldsError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQmsData();
  }, []);

  return { inspections, ncrs, holds, loading, holdsError, fetchQmsData };
}
