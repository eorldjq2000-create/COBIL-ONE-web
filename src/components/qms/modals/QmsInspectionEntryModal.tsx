"use client";

import React, { useState, useEffect } from "react";
import { X, CheckCircle2, AlertTriangle, Send } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiFetch } from "@/lib/apiClient";
import { useInspectionEntry } from "@/hooks/qms/useInspectionEntry";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import ModalPortal from "@/components/common/ModalPortal";

interface QmsInspectionEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  inspection: Record<string, unknown> | null;
  onCompleted?: () => void;
  onRequestConcession?: (inspId: string) => void;
}

export function QmsInspectionEntryModal({
  isOpen,
  onClose,
  inspection,
  onCompleted,
  onRequestConcession,
}: QmsInspectionEntryModalProps) {
  const { t } = useLanguage();
  const [spec, setSpec] = useState<QmsSpec | null>(null);
  const [specLoading, setSpecLoading] = useState(false);
  const [specError, setSpecError] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<Record<string, unknown> | null>(null);

  const itemData = (inspection?.item as Record<string, unknown>) || {};
  const itemKey = String(itemData.sku_code || itemData.item_id || inspection?.item_code || "");
  const inspType = String(inspection?.inspection_type || "INCOMING");
  const lotSize = Number(inspection?.lot_size || 1);
  const inspectionId = String(inspection?.id || "");

  useEffect(() => {
    if (!isOpen || !itemKey) return;
    setSpecLoading(true);
    setSpecError(null);
    setCompletedResult(null);

    apiFetch(`/api/qms/specs?item_key=${itemKey}&inspection_type=${inspType}&active=true`)
      .then((res: Response) => res.json())
      .then((data: { items?: QmsSpec[] }) => {
        const found = data.items?.[0] || null;
        if (!found) {
          setSpecError(t("등록된 활성 검사 기준서가 없습니다. 기준서 관리 탭에서 먼저 기준서를 등록해 주세요."));
        }
        setSpec(found);
      })
      .catch(() => setSpecError(t("기준서 조회 중 오류가 발생했습니다.")))
      .finally(() => setSpecLoading(false));
  }, [isOpen, itemKey, inspType, t]);

  const { samples, notes, setNotes, initSamples, updateCell, preview, submitting, executeInspection } =
    useInspectionEntry(inspectionId, spec, lotSize, onCompleted);

  useEffect(() => {
    if (spec) initSamples();
  }, [spec, initSamples]);

  if (!isOpen || !inspection) return null;

  const handlePasteExcel = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData("text");
    if (!text || !spec) return;
    const lines = text.trim().split(/\r?\n/);
    lines.forEach((line, rIdx) => {
      if (rIdx >= samples.length) return;
      const values = line.split("\t");
      values.forEach((val, cIdx) => {
        if (cIdx >= spec.items.length) return;
        const it = spec.items[cIdx];
        const trimmed = val.trim();
        updateCell(rIdx, it.item_no, it.type === "NUMERIC" ? (trimmed ? Number(trimmed) : "") : trimmed.toUpperCase());
      });
    });
  };

  const handleConfirmSubmit = async () => {
    if (!confirm(t("검사 판정을 전송하시겠습니까? 결과는 영구 보존되며 원본 수정이 불가능합니다."))) return;
    try {
      const res = await executeInspection();
      setCompletedResult(res);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : t("판정 전송 실패"));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="flex justify-between items-center px-6 py-4 border-b border-neutral-100 dark:border-neutral-700">
          <div>
            <h3 className="font-bold text-base text-neutral-800 dark:text-neutral-100">
              {t("품질 검사 실행 및 판정")} · {String(itemData.item_name || itemKey)}
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5 font-mono">
              LOT: {String((inspection.lot as Record<string, unknown>)?.lot_number || "-")} · {lotSize}{t("개")}
              {spec && ` · v${spec.version} (${spec.aql_level} / ${spec.aql_value}%)`}
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-full">
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4 text-xs">
          {specLoading && <p className="text-center py-8 text-neutral-500">{t("검사 기준서 조회 중...")}</p>}
          {specError && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-700 dark:text-amber-300 space-y-2">
              <p className="font-semibold">{specError}</p>
            </div>
          )}

          {spec && !completedResult && (
            <>
              <div className="flex justify-between items-center">
                <span className="text-neutral-500 font-semibold">
                  {t("권장 시료 수")}: <strong className="text-indigo-600 dark:text-indigo-400 font-mono">{samples.length}{t("개")}</strong>
                </span>
                <textarea
                  onPaste={handlePasteExcel}
                  placeholder={t("📋 여기에 엑셀 데이터 붙여넣기")}
                  rows={1}
                  className="w-48 text-[11px] px-2 py-1 border border-neutral-300 dark:border-neutral-600 rounded bg-neutral-50 dark:bg-neutral-700 resize-none"
                />
              </div>

              <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-700 rounded-xl">
                <table className="w-full text-center">
                  <thead className="bg-neutral-50 dark:bg-neutral-900/60 font-semibold text-neutral-600 dark:text-neutral-300">
                    <tr>
                      <th className="px-3 py-2 border-r border-neutral-200 dark:border-neutral-700 w-12">#</th>
                      {spec.items.map((it) => (
                        <th key={it.item_no} className="px-3 py-2 border-r border-neutral-200 dark:border-neutral-700">
                          <div>{it.name}{it.critical && <span className="text-rose-500 ml-0.5">*</span>}</div>
                          <div className="text-[10px] text-neutral-400 font-normal">
                            {it.type === "NUMERIC" ? `${it.lower ?? ""} ~ ${it.upper ?? ""} ${it.unit || ""}` : t("합/부")}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                    {samples.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/40">
                        <td className="px-2 py-1.5 font-mono text-neutral-400 border-r border-neutral-200 dark:border-neutral-700">{rIdx + 1}</td>
                        {spec.items.map((it) => {
                          const val = row[String(it.item_no)];
                          return (
                            <td key={it.item_no} className="px-2 py-1 border-r border-neutral-200 dark:border-neutral-700">
                              {it.type === "NUMERIC" ? (
                                <input
                                  type="number"
                                  step="any"
                                  value={val === undefined || val === null ? "" : String(val)}
                                  onChange={(e) => updateCell(rIdx, it.item_no, e.target.value === "" ? "" : Number(e.target.value))}
                                  className="w-24 text-center px-1 py-1 border border-neutral-300 dark:border-neutral-600 rounded dark:bg-neutral-700"
                                />
                              ) : (
                                <select
                                  value={String(val || "OK")}
                                  onChange={(e) => updateCell(rIdx, it.item_no, e.target.value)}
                                  className="px-2 py-1 border border-neutral-300 dark:border-neutral-600 rounded dark:bg-neutral-700"
                                >
                                  <option value="OK">OK</option>
                                  <option value="NG">NG</option>
                                </select>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {preview && (
                <div className="p-3 bg-neutral-50 dark:bg-neutral-900/60 rounded-xl flex justify-between items-center font-semibold">
                  <div>
                    {t("실시간 판정 요약")}: {t("불량 시료")} {preview.defect_count} / {t("허용")} {preview.accept_number}
                  </div>
                  <span className={`px-2 py-1 rounded text-xs ${preview.judgment === "PASS" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                    {preview.judgment === "PASS" ? t("합격 (PASS)") : t("불합격 (FAIL)")}
                  </span>
                </div>
              )}

              <input
                type="text"
                placeholder={t("검사 비고/특이사항 입력 (선택)")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg dark:bg-neutral-700"
              />
            </>
          )}

          {completedResult && (
            <div className="p-6 text-center space-y-3">
              {completedResult.judgment === "PASS" ? (
                <div className="text-emerald-600 dark:text-emerald-400 space-y-1">
                  <CheckCircle2 className="w-12 h-12 mx-auto" />
                  <h4 className="font-bold text-base">{t("품질 검사 합격 완료 (PASS)")}</h4>
                  <p className="text-xs text-neutral-500">{t("해당 LOT이 정상 출고 가능 상태(RELEASED)로 전환되었습니다.")}</p>
                </div>
              ) : (
                <div className="text-rose-600 dark:text-rose-400 space-y-1">
                  <AlertTriangle className="w-12 h-12 mx-auto" />
                  <h4 className="font-bold text-base">{t("품질 검사 불합격 (FAIL)")}</h4>
                  <p className="text-xs text-neutral-500">{t("해당 LOT이 보류(HELD) 처리되었으며 부적합 보고서 대상입니다.")}</p>
                  {onRequestConcession && (
                    <button
                      onClick={() => onRequestConcession(inspectionId)}
                      className="mt-3 px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold text-xs"
                    >
                      {t("특채(조건부 합격) 승인 요청")}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-neutral-100 dark:border-neutral-700 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 rounded-lg text-xs font-semibold">
            {completedResult ? t("닫기") : t("취소")}
          </button>
          {spec && !completedResult && (
            <button
              onClick={handleConfirmSubmit}
              disabled={submitting}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? t("판정 처리 중...") : t("판정 확정 및 전송")}
            </button>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
