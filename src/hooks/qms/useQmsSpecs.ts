"use client";

import { useState, useEffect, useCallback } from "react";
import { apiFetch } from "@/lib/apiClient";
import { toKstDateString } from "@/lib/kst";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";

function normalizeSpecRow(raw: Record<string, unknown>): QmsSpec {
  const plan = (raw.sampling_plan as Record<string, unknown> | undefined) ?? {};
  return {
    ...(raw as unknown as QmsSpec),
    item_key: (raw.item_key as string) || (raw.item_id as string) || "",
    item_name: (raw.item_name as string) || (plan.item_name as string) || (raw.item_id as string) || "",
    inspection_type: ((raw.inspection_type as string) || (plan.inspection_type as string) || "INCOMING") as QmsSpec["inspection_type"],
    version: Number(raw.version ?? raw.revision ?? 1) || 1,
    active: typeof raw.active === "boolean" ? raw.active : raw.status !== "CANCELLED",
    items: Array.isArray(raw.items) ? raw.items : Array.isArray(plan.items) ? plan.items : [],
  };
}

export function useQmsSpecs(itemKey?: string, inspectionType?: string) {
  const [specs, setSpecs] = useState<QmsSpec[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSpecs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (itemKey) params.set("item_id", itemKey);

      const queryStr = params.toString();
      const res = await apiFetch(`/api/v2/r/quality-specs${queryStr ? `?${queryStr}` : ""}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = typeof data.error === "string" ? data.error : data.error?.message || "기준서 조회 실패";
        throw new Error(msg);
      }
      const data = await res.json();
      const rawRows = Array.isArray(data.rows) ? data.rows : Array.isArray(data.items) ? data.items : [];
      const mapped = rawRows.map((row: Record<string, unknown>) => normalizeSpecRow(row));
      setSpecs(inspectionType ? mapped.filter((s: QmsSpec) => s.inspection_type === inspectionType) : mapped);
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
    const res = await apiFetch(`/api/v2/r/quality-specs/${encodeURIComponent(specId)}/cancel`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({ reason: "deactivated" }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const msg = typeof data.error === "string" ? data.error : data.error?.message || "기준서 비활성화 실패";
      throw new Error(msg);
    }
    await fetchSpecs();
  };

  const saveSpec = async (payload: Partial<QmsSpec> & { item_id?: string; revision?: string; valid_from?: string; sampling_plan?: Record<string, unknown> }) => {
    const body = payload.item_id
      ? {
          item_id: payload.item_id,
          revision: payload.revision || String(payload.version ?? "A"),
          valid_from: payload.valid_from || toKstDateString(),
          sampling_plan: payload.sampling_plan || {
            item_name: payload.item_name,
            inspection_type: payload.inspection_type,
            aql_level: payload.aql_level,
            aql_value: payload.aql_value,
            items: payload.items || [],
          },
        }
      : payload;
    const res = await apiFetch("/api/v2/r/quality-specs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof data.error === "string" ? data.error : data.error?.message || "기준서 저장 실패";
      const err = new Error(msg);
      (err as { code?: string; active_spec_id?: string }).code = data.code || data.error?.code;
      (err as { code?: string; active_spec_id?: string }).active_spec_id = data.active_spec_id;
      throw err;
    }
    await fetchSpecs();
    return data;
  };

  return { specs, loading, error, reload: fetchSpecs, deactivateSpec, saveSpec };
}
