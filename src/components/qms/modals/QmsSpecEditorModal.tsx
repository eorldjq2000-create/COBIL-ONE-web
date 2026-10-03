"use client";

import React, { useState } from "react";
import { X, Plus, Trash2, Save } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { QmsSpec, QmsSpecItem, QmsInspectionType, QmsAqlLevel, QmsAqlValue } from "@/lib/qms/qmsSpecTypes";
import ModalPortal from "@/components/common/ModalPortal";

interface QmsSpecEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  baseSpec?: QmsSpec | null;
  onSave: (payload: Partial<QmsSpec>) => Promise<unknown>;
}

export function QmsSpecEditorModal({ isOpen, onClose, baseSpec, onSave }: QmsSpecEditorModalProps) {
  const { t } = useLanguage();
  const isNewVersion = Boolean(baseSpec?.id);

  const [itemKey, setItemKey] = useState(baseSpec?.item_key || "");
  const [itemName, setItemName] = useState(baseSpec?.item_name || "");
  const [inspectionType, setInspectionType] = useState<QmsInspectionType>(baseSpec?.inspection_type || "INCOMING");
  const [aqlLevel, setAqlLevel] = useState<QmsAqlLevel>(baseSpec?.aql_level || "II");
  const [aqlValue, setAqlValue] = useState<QmsAqlValue>(baseSpec?.aql_value || 2.5);
  const [changeNote, setChangeNote] = useState("");
  const [items, setItems] = useState<QmsSpecItem[]>(
    baseSpec?.items || [
      { item_no: 1, name: "치수", type: "NUMERIC", lower: 9.5, upper: 10.5, critical: false },
      { item_no: 2, name: "외관", type: "PASS_FAIL", critical: true },
    ]
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleAddItem = () => {
    if (items.length >= 30) return;
    const nextNo = items.length > 0 ? Math.max(...items.map((i) => i.item_no)) + 1 : 1;
    setItems((prev) => [...prev, { item_no: nextNo, name: "", type: "NUMERIC", critical: false }]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof QmsSpecItem, val: unknown) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: val };
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemKey.trim() || !itemName.trim()) return setError(t("품목 식별키와 품목명은 필수입니다."));
    if (isNewVersion && !changeNote.trim()) return setError(t("새 버전 등록 시 변경 사유는 필수입니다."));
    if (items.some((it) => !it.name.trim())) return setError(t("모든 검사 항목의 이름을 입력하세요."));

    setSaving(true);
    setError(null);
    try {
      await onSave({
        item_key: itemKey.trim(),
        item_name: itemName.trim(),
        inspection_type: inspectionType,
        aql_level: aqlLevel,
        aql_value: aqlValue,
        items,
        change_note: changeNote.trim(),
        supersedes: isNewVersion ? baseSpec?.id : undefined,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("기준서 저장 중 오류가 발생했습니다."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl text-xs">
        <div className="flex justify-between items-center px-6 py-4 border-b border-neutral-100 dark:border-neutral-700">
          <h3 className="font-bold text-base text-neutral-800 dark:text-neutral-100">
            {isNewVersion ? `${t("검사 기준서 새 버전 개정")} (v${baseSpec?.version} → v${(baseSpec?.version || 1) + 1})` : t("신규 검사 기준서 등록")}
          </h3>
          <button onClick={onClose} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-full">
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            {error && <div className="p-3 bg-rose-50 text-rose-600 rounded-lg">{error}</div>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("품목 식별키 (SKU/품번) *")}</label>
                <input
                  type="text"
                  value={itemKey}
                  onChange={(e) => setItemKey(e.target.value)}
                  disabled={isNewVersion}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600 disabled:opacity-60"
                  placeholder="예: SKU-SNS-001"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("품목 표시명 *")}</label>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600"
                  placeholder="예: 광학 센서 모듈"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("검사 유형")}</label>
                <select
                  value={inspectionType}
                  onChange={(e) => setInspectionType(e.target.value as QmsInspectionType)}
                  disabled={isNewVersion}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600"
                >
                  <option value="INCOMING">{t("수입검사 (IQC)")}</option>
                  <option value="IN_PROCESS">{t("공정검사 (IPQC)")}</option>
                  <option value="FINAL_OUTGOING">{t("출하검사 (OQC)")}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("AQL 검사 수준")}</label>
                <select
                  value={aqlLevel}
                  onChange={(e) => setAqlLevel(e.target.value as QmsAqlLevel)}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600"
                >
                  <option value="I">{t("Level I (완화)")}</option>
                  <option value="II">{t("Level II (보통 표준)")}</option>
                  <option value="III">{t("Level III (엄격)")}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("AQL 목표 불량률 (%)")}</label>
                <select
                  value={aqlValue}
                  onChange={(e) => setAqlValue(Number(e.target.value) as QmsAqlValue)}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600"
                >
                  <option value={1.0}>1.0%</option>
                  <option value={2.5}>2.5% (권장)</option>
                  <option value={4.0}>4.0%</option>
                </select>
              </div>
            </div>

            {isNewVersion && (
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("개정/변경 사유 *")}</label>
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder={t("예: 허용 오차 공차 강화 및 외관 검사항목 추가")}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600"
                />
              </div>
            )}

            <div>
              <div className="flex justify-between items-center mb-2">
                <span className="font-semibold text-neutral-700 dark:text-neutral-200">{t("검사 측정 항목")} ({items.length}/30)</span>
                <button type="button" onClick={handleAddItem} className="flex items-center gap-1 text-indigo-600 font-semibold hover:underline">
                  <Plus className="w-3.5 h-3.5" />{t("항목 추가")}
                </button>
              </div>
              <div className="space-y-2 border border-neutral-200 dark:border-neutral-700 rounded-xl p-3 bg-neutral-50/50 dark:bg-neutral-900/30">
                {items.map((it, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 bg-white dark:bg-neutral-800 p-2 rounded-lg border border-neutral-200 dark:border-neutral-700">
                    <span className="font-mono text-neutral-400 w-5">#{idx + 1}</span>
                    <input
                      type="text"
                      placeholder={t("항목명*")}
                      value={it.name}
                      onChange={(e) => handleItemChange(idx, "name", e.target.value)}
                      className="w-28 px-2 py-1 border rounded dark:bg-neutral-700"
                    />
                    <select
                      value={it.type}
                      onChange={(e) => handleItemChange(idx, "type", e.target.value)}
                      className="px-2 py-1 border rounded dark:bg-neutral-700"
                    >
                      <option value="NUMERIC">{t("수치형")}</option>
                      <option value="PASS_FAIL">{t("합/부")}</option>
                    </select>
                    {it.type === "NUMERIC" && (
                      <>
                        <input
                          type="number"
                          step="any"
                          placeholder={t("하한")}
                          value={it.lower ?? ""}
                          onChange={(e) => handleItemChange(idx, "lower", e.target.value === "" ? undefined : Number(e.target.value))}
                          className="w-16 px-1.5 py-1 border rounded dark:bg-neutral-700 text-center"
                        />
                        <input
                          type="number"
                          step="any"
                          placeholder={t("상한")}
                          value={it.upper ?? ""}
                          onChange={(e) => handleItemChange(idx, "upper", e.target.value === "" ? undefined : Number(e.target.value))}
                          className="w-16 px-1.5 py-1 border rounded dark:bg-neutral-700 text-center"
                        />
                        <input
                          type="text"
                          placeholder={t("단위")}
                          value={it.unit || ""}
                          onChange={(e) => handleItemChange(idx, "unit", e.target.value)}
                          className="w-12 px-1 py-1 border rounded dark:bg-neutral-700 text-center"
                        />
                      </>
                    )}
                    <label className="flex items-center gap-1 text-[11px] text-neutral-500 cursor-pointer ml-auto">
                      <input
                        type="checkbox"
                        checked={it.critical}
                        onChange={(e) => handleItemChange(idx, "critical", e.target.checked)}
                        className="rounded text-rose-600 focus:ring-0"
                      />
                      <span>{t("치명 결함")}</span>
                    </label>
                    <button type="button" onClick={() => handleRemoveItem(idx)} className="p-1 text-neutral-400 hover:text-rose-600 rounded">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="px-6 py-3 border-t border-neutral-100 dark:border-neutral-700 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 rounded-lg font-semibold">
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold shadow-sm disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? t("저장 중...") : t("기준서 저장")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
