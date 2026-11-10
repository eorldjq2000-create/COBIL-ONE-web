"use client";

import React, { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2List, v2Mutate } from "@/lib/v2/client";

export interface CapaRow {
  id: string;
  document_no: string;
  nonconformance_id: string | null;
  root_cause: string | null;
  action_plan: string | null;
  status: string;
  created_at?: string;
  row_version?: number;
}

export function QmsCapasTab() {
  const { t } = useLanguage();
  const [capas, setCapas] = useState<CapaRow[]>([]);
  const [selectedCapa, setSelectedCapa] = useState<CapaRow | null>(null);
  const [rootCause, setRootCause] = useState("");
  const [actionPlan, setActionPlan] = useState("");
  const [saving, setSaving] = useState(false);
  const saveIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const transitionIdemRef = useRef<{ sig: string; key: string } | null>(null);

  const loadCapas = async () => {
    try {
      const res = await v2List<CapaRow>("capas", {});
      setCapas(res.rows || []);
    } catch {
      toast.error(t("CAPA 목록 조회 중 오류가 발생했습니다."));
    }
  };

  useEffect(() => { loadCapas(); }, []);

  const handleSelect = (capa: CapaRow) => {
    setSelectedCapa(capa);
    setRootCause(capa.root_cause || "");
    setActionPlan(capa.action_plan || "");
  };

  const handleSave = async () => {
    if (!selectedCapa) return;
    setSaving(true);
    try {
      const path = `/api/v2/r/capas/${selectedCapa.id}`;
      const method = "PATCH";
      const body = JSON.stringify({
        root_cause: rootCause,
        action_plan: actionPlan,
        row_version: selectedCapa.row_version ?? 1,
      });
      const sig = JSON.stringify([method, path, body]);
      if (!saveIdemRef.current || saveIdemRef.current.sig !== sig) {
        saveIdemRef.current = { sig, key: crypto.randomUUID() };
      }
      const updated = await v2Mutate<CapaRow>(path, {
        method,
        headers: { "Idempotency-Key": saveIdemRef.current.key },
        body,
      });
      saveIdemRef.current = null;
      toast.success(t("CAPA 저장 완료"));
      setSelectedCapa(updated);
      setCapas((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("CAPA 저장 중 오류가 발생했습니다.");
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (target_status: string) => {
    if (!selectedCapa) return;
    setSaving(true);
    try {
      const path = `/api/v2/r/capas/${selectedCapa.id}/transition`;
      const method = "POST";
      const body = JSON.stringify({ from: selectedCapa.status, to: target_status });
      const sig = JSON.stringify([method, path, body]);
      if (!transitionIdemRef.current || transitionIdemRef.current.sig !== sig) {
        transitionIdemRef.current = { sig, key: crypto.randomUUID() };
      }
      const updated = await v2Mutate<CapaRow>(path, {
        method,
        headers: { "Idempotency-Key": transitionIdemRef.current.key },
        body,
      });
      transitionIdemRef.current = null;
      toast.success(t("단계 변경 완료"));
      setSelectedCapa(updated);
      setCapas((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("단계 변경 중 오류가 발생했습니다.");
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const nextStatusMap: Record<string, string> = {
    OPEN: "IMPLEMENTED", IMPLEMENTED: "VERIFIED", VERIFIED: "CLOSED",
  };
  const nextStatus = selectedCapa ? nextStatusMap[selectedCapa.status] : null;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              <tr>
                <th className="p-3">{t("CAPA 번호")}</th>
                <th className="p-3">{t("NCR ID")}</th>
                <th className="p-3">{t("근본 원인")}</th>
                <th className="p-3">{t("시정 조치 계획")}</th>
                <th className="p-3">{t("진행 단계")}</th>
                <th className="p-3">{t("등록일")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
              {capas.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-neutral-400">{t("등록된 CAPA가 없습니다.")}</td></tr>
              ) : (
                capas.map((c) => (
                  <tr key={c.id} onClick={() => handleSelect(c)} className={`cursor-pointer transition ${selectedCapa?.id === c.id ? "bg-indigo-50/60 dark:bg-indigo-950/30" : "hover:bg-neutral-50 dark:hover:bg-neutral-700/40"}`}>
                    <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">{c.document_no}</td>
                    <td className="p-3 font-mono text-neutral-500">{c.nonconformance_id || "-"}</td>
                    <td className="p-3 font-semibold text-neutral-800 dark:text-neutral-200 max-w-xs truncate">{c.root_cause || "-"}</td>
                    <td className="p-3 text-neutral-600 dark:text-neutral-300 max-w-xs truncate">{c.action_plan || "-"}</td>
                    <td className="p-3"><span className="px-2 py-0.5 text-[10px] font-bold rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">{c.status}</span></td>
                    <td className="p-3 font-mono text-neutral-600 dark:text-neutral-400">{c.created_at ? c.created_at.slice(0, 10) : "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="p-3 text-xs text-neutral-500 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700">
          {t("※ 8D 상세 항목(D1/D3/D6/D7) 및 목표일(target_date)은 자원 보강 준비 중입니다.")}
        </div>
      </div>

      {selectedCapa && (
        <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b pb-3 border-neutral-200 dark:border-neutral-700 flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{t("시정조치 계획 상세")} ({selectedCapa.document_no})</h3>
              <p className="text-xs text-neutral-500">{t("상태")}: {selectedCapa.status}</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {nextStatus && (
                <button disabled={saving} onClick={() => handleTransition(nextStatus)} className="px-2.5 py-1 text-xs font-semibold rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 transition">
                  {t("다음 단계")}: {nextStatus}
                </button>
              )}
              {selectedCapa.status === "OPEN" && (
                <button disabled={saving} onClick={handleSave} className="px-3 py-1 text-xs font-bold rounded bg-indigo-600 hover:bg-indigo-700 text-white transition disabled:opacity-50">
                  {saving ? t("저장 중...") : t("저장")}
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1 text-neutral-700 dark:text-neutral-300">{t("근본 원인 (root_cause)")}</label>
              <textarea rows={2} disabled={selectedCapa.status !== "OPEN"} value={rootCause} onChange={(e) => setRootCause(e.target.value)} className="w-full p-2 border rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-900" />
            </div>
            <div>
              <label className="block font-semibold mb-1 text-neutral-700 dark:text-neutral-300">{t("시정 조치 계획 (action_plan)")}</label>
              <textarea rows={2} disabled={selectedCapa.status !== "OPEN"} value={actionPlan} onChange={(e) => setActionPlan(e.target.value)} className="w-full p-2 border rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-900" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
