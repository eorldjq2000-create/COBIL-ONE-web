"use client";

import React, { useState, useMemo } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, ReferenceLine, Tooltip } from "recharts";
import { useLanguage } from "@/contexts/LanguageContext";
import { useQmsSpecs } from "@/hooks/qms/useQmsSpecs";
import { useV2List } from "@/hooks/v2/useV2List";
import { useQmsSpc } from "./useQmsSpc";
import { toKstDateString } from "@/lib/qms/qmsReport";
import { calculateSpc, type SpcReason } from "@/lib/qms/spc";
import { QmsSpcCapabilityCard } from "./QmsSpcCapabilityCard";

const renderSpcDot = (color: string) => (p: any) => {
  if (!p.cx || !p.cy) return null;
  const isAlert = Boolean(p.payload?.outOfControl || p.payload?.outOfSpec);
  return (
    <circle
      key={`${p.cx}-${p.cy}`}
      cx={p.cx}
      cy={p.cy}
      r={isAlert ? 5 : 3}
      fill={isAlert ? "#ef4444" : color}
      stroke={isAlert ? "#fff" : "none"}
      strokeWidth={isAlert ? 2 : 0}
    />
  );
};

export function QmsSpcTab() {
  const { t } = useLanguage();
  const { specs, loading: specsLoading } = useQmsSpecs();
  const [selectedSpecId, setSelectedSpecId] = useState("");
  const [selectedItemNo, setSelectedItemNo] = useState<number | null>(null);

  const initialRange = useMemo(() => {
    const now = new Date();
    return { from: toKstDateString(new Date(now.getTime() - 90 * 86400000)), to: toKstDateString(now) };
  }, []);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);

  const activeSpecs = useMemo(() => specs.filter((s) => s.active), [specs]);
  const currentSpec = useMemo(() => activeSpecs.find((s) => s.id === selectedSpecId) ?? null, [activeSpecs, selectedSpecId]);
  const numericItems = useMemo(() => (currentSpec?.items ?? []).filter((it) => it.type === "NUMERIC"), [currentSpec]);

  const handleSpecChange = (specId: string) => {
    setSelectedSpecId(specId);
    const spec = activeSpecs.find((s) => s.id === specId);
    const firstNum = (spec?.items ?? []).find((it) => it.type === "NUMERIC");
    setSelectedItemNo(firstNum ? firstNum.item_no : null);
  };

  const { data: v2Inspections } = useV2List<any>("quality-inspections", {
    filters: selectedSpecId ? { quality_spec_id: selectedSpecId } : undefined,
  }, { enabled: Boolean(selectedSpecId) });

  const { data: hookData, loading: hookLoading, error, reload } = useQmsSpc(selectedSpecId || null, selectedItemNo, from, to);

  const calculatedData = useMemo(() => {
    if (!selectedSpecId || selectedItemNo === null || !v2Inspections || v2Inspections.length === 0) return null;
    return calculateSpc(v2Inspections, selectedItemNo);
  }, [v2Inspections, selectedSpecId, selectedItemNo]);

  const data = hookData || calculatedData;
  const loading = hookLoading;
  const hasOutlier = data?.points.some((p) => p.outOfControl || p.outOfSpec);

  const renderReason = (reason: SpcReason | null) => {
    if (!reason) return null;
    switch (reason) {
      case "TOO_FEW_POINTS":
        return <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs rounded-lg border border-amber-200 dark:border-amber-800">{t("관리 한계 계산에 필요한 점이 부족합니다 (최소 5개 이상 필요).")}</div>;
      case "SUBGROUP_UNSUPPORTED":
        return <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs rounded-lg border border-amber-200 dark:border-amber-800">{t("지원되지 않는 시료 크기입니다 (부분군 크기 2~10만 지원).")}</div>;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-2">
          <span>{t("공정능력지수")}</span>
          <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400">
            {t("통계적 공정 관리 (SPC) 및 공정능력 분석")}
          </span>
        </h3>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <select value={selectedSpecId} onChange={(e) => handleSpecChange(e.target.value)} className="text-xs px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
              <option value="">{t("기준서 선택")}</option>
              {activeSpecs.map((s) => (<option key={s.id} value={s.id}>{s.item_name} (v{s.version})</option>))}
            </select>
            <select value={selectedItemNo ?? ""} onChange={(e) => setSelectedItemNo(e.target.value ? Number(e.target.value) : null)} disabled={!selectedSpecId || numericItems.length === 0} className="text-xs px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
              <option value="">{t("측정 항목 선택")}</option>
              {numericItems.map((it) => (<option key={it.item_no} value={it.item_no}>{it.item_no}. {it.name} {it.unit ? `(${it.unit})` : ""}</option>))}
            </select>
            <div className="flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-300">
              <span>{t("시작일")}</span>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2 py-1 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
              <span>~</span>
              <span>{t("종료일")}</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2 py-1 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
            </div>
            <button onClick={reload} disabled={loading} className="px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-xs font-semibold rounded-lg text-neutral-700 dark:text-neutral-300">{t("조회")}</button>
          </div>
        </div>
        {selectedSpecId && numericItems.length === 0 && !specsLoading && (
          <div className="text-xs text-amber-600 dark:text-amber-400">{t("조회할 수치형 측정 항목이 없습니다.")}</div>
        )}
      </div>

      {data && "truncated" in data && (data as any).truncated && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs rounded-lg border border-amber-200 dark:border-amber-800">{t("조회 건수가 200건을 초과하여 최근 200건만 표시됩니다.")}</div>
      )}
      {renderReason(data?.reason ?? null)}
      {hasOutlier && (
        <div className="p-3 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 text-xs rounded-lg border border-red-200 dark:border-red-800">{t("관리 한계 이탈 또는 규격 이탈 점이 감지되었습니다.")}</div>
      )}
      {loading && <div className="text-center py-12 text-xs text-neutral-500">{t("관리도 데이터를 불러오는 중...")}</div>}
      {error && !loading && <div className="text-center py-12 text-xs text-red-500">{error}</div>}
      {!selectedSpecId && !loading && <div className="text-center py-12 text-xs text-neutral-400">{t("기준서와 측정 항목을 선택해주세요.")}</div>}
      {selectedSpecId && selectedItemNo !== null && !loading && !error && data && data.points.length === 0 && (
        <div className="text-center py-12 text-xs text-neutral-400">{t("검사 데이터가 없습니다.")}</div>
      )}

      {data && data.points.length > 0 && !loading && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2">
              <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t("X̄ 관리도 (평균)")}</h4>
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height={250}>
                  <LineChart data={data.points} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="at" tickFormatter={(v) => (v ? v.slice(5, 10) : "")} fontSize={10} />
                    <YAxis tickFormatter={(v) => Number(v).toFixed(2)} fontSize={10} domain={["auto", "auto"]} />
                    <Tooltip formatter={(v: any) => [Number(v || 0).toFixed(2), "X̄"]} />
                    {data.limits?.clX != null && <ReferenceLine y={data.limits.clX} stroke="#10b981" strokeDasharray="3 3" />}
                    {data.limits?.uclX != null && <ReferenceLine y={data.limits.uclX} stroke="#ef4444" strokeDasharray="3 3" />}
                    {data.limits?.lclX != null && <ReferenceLine y={data.limits.lclX} stroke="#ef4444" strokeDasharray="3 3" />}
                    {data.spec.upper != null && <ReferenceLine y={data.spec.upper} stroke="#f59e0b" />}
                    {data.spec.lower != null && <ReferenceLine y={data.spec.lower} stroke="#f59e0b" />}
                    <Line type="monotone" dataKey="xbar" stroke="#4f46e5" dot={renderSpcDot("#4f46e5")} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2">
              <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t("R 관리도 (범위)")}</h4>
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height={250}>
                  <LineChart data={data.points} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="at" tickFormatter={(v) => (v ? v.slice(5, 10) : "")} fontSize={10} />
                    <YAxis tickFormatter={(v) => Number(v).toFixed(2)} fontSize={10} domain={["auto", "auto"]} />
                    <Tooltip formatter={(v: any) => [Number(v || 0).toFixed(2), "R"]} />
                    {data.limits?.clR != null && <ReferenceLine y={data.limits.clR} stroke="#10b981" strokeDasharray="3 3" />}
                    {data.limits?.uclR != null && <ReferenceLine y={data.limits.uclR} stroke="#ef4444" strokeDasharray="3 3" />}
                    {data.limits?.lclR != null && <ReferenceLine y={data.limits.lclR} stroke="#ef4444" strokeDasharray="3 3" />}
                    <Line type="monotone" dataKey="r" stroke="#06b6d4" dot={renderSpcDot("#06b6d4")} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          <QmsSpcCapabilityCard limits={data.limits} spec={data.spec} />
        </>
      )}
    </div>
  );
}
