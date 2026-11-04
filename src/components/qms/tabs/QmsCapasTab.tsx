"use client";

import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { canEdit8D, capaToForm, diff8D, getNextStageButtonLabel, getStageLabel, nextStagesFor } from "./qmsCapa.logic";

export function QmsCapasTab() {
  const { t } = useLanguage();
  const [capas, setCapas] = useState<any[]>([]);
  const [selectedCapa, setSelectedCapa] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [formState, setFormState] = useState(capaToForm(null));

  const loadCapas = async () => {
    try {
      const res = await fetch("/api/qms/capas");
      if (res.ok) {
        const data = await res.json();
        setCapas(Array.isArray(data.capas) ? data.capas : []);
      }
    } catch {
      toast.error(t("CAPA 목록 조회 중 오류가 발생했습니다."));
    }
  };

  useEffect(() => { loadCapas(); }, []);

  const handleSelect = (capa: any) => {
    setSelectedCapa(capa);
    setFormState(capaToForm(capa));
  };

  const handleSave8D = async () => {
    if (!selectedCapa) return;
    const diff = diff8D(selectedCapa, formState);
    if (Object.keys(diff).length === 0) {
      toast.info(t("변경 사항이 없습니다."));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/qms/capas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capaId: selectedCapa.id, eightDUpdates: diff }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t("CAPA 저장 실패"));
        return;
      }
      toast.success(t("CAPA 저장 완료"));
      const updated = data.capa;
      setSelectedCapa(updated);
      setCapas((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      toast.error(t("CAPA 저장 중 오류가 발생했습니다."));
    } finally { setSaving(false); }
  };

  const handleStageChange = async (nextStage: string) => {
    if (!selectedCapa) return;
    setSaving(true);
    try {
      const res = await fetch("/api/qms/capas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capaId: selectedCapa.id, nextStage }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t("단계 변경 실패"));
        return;
      }
      toast.success(t("단계 변경 완료"));
      const updated = data.capa;
      setSelectedCapa(updated);
      setCapas((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      toast.error(t("단계 변경 중 오류가 발생했습니다."));
    } finally { setSaving(false); }
  };

  const handleToggleEffectiveness = async (checked: boolean) => {
    if (!selectedCapa) return;
    try {
      const res = await fetch("/api/qms/capas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capaId: selectedCapa.id, effectiveness_verified: checked }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || t("효과성 확인 업데이트 실패"));
        return;
      }
      toast.success(t("효과성 확인 완료"));
      const updated = data.capa;
      setSelectedCapa(updated);
      setCapas((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      toast.error(t("효과성 확인 중 오류가 발생했습니다."));
    }
  };

  const currentStage = selectedCapa?.stage || "ISSUED";
  const editable = selectedCapa ? canEdit8D(currentStage) : false;
  const nextStages = selectedCapa ? nextStagesFor(currentStage) : [];

  const fields: { key: keyof typeof formState; label: string; full?: boolean }[] = [
    { key: "d1_team", label: t("D1 대책팀 (한 줄에 한 팀)") },
    { key: "d2_problem", label: t("D2 문제 정의") },
    { key: "d3_containment", label: t("D3 긴급 봉쇄 조치") },
    { key: "d4_root_cause_5why", label: t("D4 근본 원인 5Why (한 줄에 하나)") },
    { key: "d5_corrective_action", label: t("D5 시정 조치 계획") },
    { key: "d6_implementation_plan", label: t("D6 실행 계획") },
    { key: "d7_prevent_recurrence", label: t("D7 재발 방지 대책"), full: true },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto"><table className="w-full text-left text-xs">
          <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
            <tr>
              <th className="p-3">{t("CAPA 번호")}</th>
              <th className="p-3">{t("CAPA 제목")}</th>
              <th className="p-3">{t("진행 단계")}</th>
              <th className="p-3">{t("목표일")}</th>
              <th className="p-3 text-right">{t("효과성 확인")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
            {capas.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-neutral-400">{t("등록된 CAPA가 없습니다.")}</td></tr>
            ) : (
              capas.map((c) => (
                <tr key={c.id} onClick={() => handleSelect(c)} className={`cursor-pointer transition ${selectedCapa?.id === c.id ? "bg-indigo-50/60 dark:bg-indigo-950/30" : "hover:bg-neutral-50 dark:hover:bg-neutral-700/40"}`}>
                  <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">{c.capa_number || c.id}</td>
                  <td className="p-3 font-semibold text-neutral-800 dark:text-neutral-200">{c.title}</td>
                  <td className="p-3"><span className="px-2 py-0.5 text-[10px] font-bold rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">{getStageLabel(c.stage || "ISSUED", t)}</span></td>
                  <td className="p-3 font-mono text-neutral-600 dark:text-neutral-400">{c.target_date || "-"}</td>
                  <td className="p-3 text-right font-bold text-[11px]">{c.effectiveness_verified ? <span className="text-emerald-600 dark:text-emerald-400">{t("확인 완료")}</span> : <span className="text-neutral-400">{t("미확인")}</span>}</td>
                </tr>
              ))
            )}
          </tbody>
        </table></div>
      </div>

      {selectedCapa && (
        <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b pb-3 border-neutral-200 dark:border-neutral-700 flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{t("8D 시정조치 보고서")} ({selectedCapa.capa_number || selectedCapa.id})</h3>
              <p className="text-xs text-neutral-500">{getStageLabel(currentStage, t)} {!editable && `(${t("종료 또는 취소된 CAPA는 편집할 수 없습니다.")})`}</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {currentStage === "VERIFYING" && (
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-neutral-700 dark:text-neutral-300">
                  <input type="checkbox" checked={Boolean(selectedCapa.effectiveness_verified)} onChange={(e) => handleToggleEffectiveness(e.target.checked)} className="rounded text-indigo-600" />
                  {t("효과성 확인")}
                </label>
              )}
              {nextStages.map((stg) => (
                <button key={stg} disabled={saving} onClick={() => handleStageChange(stg)} className="px-2.5 py-1 text-xs font-semibold rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 transition">
                  {getNextStageButtonLabel(stg, t)}
                </button>
              ))}
              {editable && (
                <button disabled={saving} onClick={handleSave8D} className="px-3 py-1 text-xs font-bold rounded bg-indigo-600 hover:bg-indigo-700 text-white transition disabled:opacity-50">
                  {saving ? t("저장 중...") : t("저장")}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {fields.map((f) => (
              <div key={f.key} className={f.full ? "md:col-span-2" : ""}>
                <label className="block font-semibold mb-1 text-neutral-700 dark:text-neutral-300">{f.label}</label>
                <textarea rows={2} disabled={!editable} value={formState[f.key]} onChange={(e) => setFormState({ ...formState, [f.key]: e.target.value })} className="w-full p-2 border rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-900" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
