"use client";

import { useState, useMemo, useCallback } from "react";
import { judgeBySpec } from "@/lib/qms/judgeBySpec";
import { apiFetch } from "@/lib/apiClient";
import type { QmsSpec, QmsJudgeResult } from "@/lib/qms/qmsSpecTypes";

export function useInspectionEntry(
  inspectionId: string,
  spec: QmsSpec | null,
  lotSize: number,
  onSuccess?: () => void
) {
  const sampleCount = useMemo(() => {
    if (!spec) return 0;
    try {
      const res = judgeBySpec(spec, [], 1);
      return lotSize === 1 ? 1 : res.recommended_sample_size;
    } catch (e: unknown) {
      const err = e as { details?: { expected?: number } };
      return err?.details?.expected || 1;
    }
  }, [spec, lotSize]);

  const [samples, setSamples] = useState<Array<Record<string, unknown>>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [notes, setNotes] = useState("");

  const initSamples = useCallback(() => {
    if (!spec || sampleCount <= 0) return;
    const initialRows: Array<Record<string, unknown>> = Array.from(
      { length: sampleCount },
      () => {
        const row: Record<string, unknown> = {};
        spec.items.forEach((it) => {
          row[String(it.item_no)] = it.type === "PASS_FAIL" ? "OK" : "";
        });
        return row;
      }
    );
    setSamples(initialRows);
  }, [spec, sampleCount]);

  const updateCell = (rowIndex: number, itemNo: number, value: unknown) => {
    setSamples((prev) => {
      const copy = [...prev];
      copy[rowIndex] = { ...copy[rowIndex], [String(itemNo)]: value };
      return copy;
    });
  };

  const preview = useMemo<QmsJudgeResult | null>(() => {
    if (!spec || samples.length === 0 || samples.length !== sampleCount) return null;
    try {
      const numericProcessed = samples.map((row) => {
        const cleaned: Record<string, unknown> = {};
        spec.items.forEach((it) => {
          const raw = row[String(it.item_no)];
          if (it.type === "NUMERIC") {
            cleaned[String(it.item_no)] = typeof raw === "number" ? raw : Number(raw);
          } else {
            cleaned[String(it.item_no)] = raw;
          }
        });
        return cleaned;
      });
      return judgeBySpec(spec, numericProcessed, lotSize);
    } catch {
      return null;
    }
  }, [spec, samples, sampleCount, lotSize]);

  const executeInspection = async () => {
    if (!spec) throw new Error("검사 기준서가 필요합니다.");
    setSubmitting(true);
    try {
      const numericProcessed = samples.map((row) => {
        const cleaned: Record<string, unknown> = {};
        spec.items.forEach((it) => {
          const raw = row[String(it.item_no)];
          if (it.type === "NUMERIC") {
            const num = typeof raw === "number" ? raw : Number(raw);
            cleaned[String(it.item_no)] = Number.isFinite(num) ? num : raw;
          } else {
            cleaned[String(it.item_no)] = raw;
          }
        });
        return cleaned;
      });

      const res = await apiFetch(`/api/qms/inspections/${inspectionId}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spec_id: spec.id,
          samples: numericProcessed,
          notes,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || "검사 판정 전송 실패");
        (err as { code?: string; active_spec_id?: string }).code = data.code;
        (err as { code?: string; active_spec_id?: string }).active_spec_id = data.active_spec_id;
        throw err;
      }
      onSuccess?.();
      return data;
    } finally {
      setSubmitting(false);
    }
  };

  return {
    sampleCount,
    samples,
    notes,
    setNotes,
    initSamples,
    updateCell,
    preview,
    submitting,
    executeInspection,
  };
}
