"use client";

import React, { useState } from "react";
import { X, Save } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { QmsSpec, QmsSpecItem, QmsInspectionType, QmsAqlLevel, QmsAqlValue } from "@/lib/qms/qmsSpecTypes";
import ModalPortal from "@/components/common/ModalPortal";
import { QmsSpecItemsEditor } from "./QmsSpecItemsEditor";
import { useV2SelectOptions } from "./useQmsModalOptions";

interface QmsSpecEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  baseSpec?: QmsSpec | null;
  onSave: (payload: Partial<QmsSpec>) => Promise<unknown>;
}

export function QmsSpecEditorModal({ isOpen, onClose, baseSpec, onSave }: QmsSpecEditorModalProps) {
  const { t } = useLanguage();
  const isNewVersion = Boolean(baseSpec?.id);
  const catalogItems = useV2SelectOptions(isOpen, "/api/v2/r/items?limit=200");

  const [itemKey, setItemKey] = useState(baseSpec?.item_key || "");
  const [itemId, setItemId] = useState((baseSpec as any)?.item_id || baseSpec?.item_key || "");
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemKey.trim() || !itemName.trim() || !itemId.trim()) return setError(t("품목 정보는 필수입니다."));
    if (isNewVersion && !changeNote.trim()) return setError(t("새 버전 등록 시 변경 사유는 필수입니다."));
    if (items.some((it) => !it.name.trim())) return setError(t("모든 검사 항목의 이름을 입력하세요."));

    setSaving(true);
    setError(null);
    try {
      await onSave({
        item_id: itemId.trim(),
        item_key: itemKey.trim(),
        item_name: itemName.trim(),
        inspection_type: inspectionType,
        aql_level: aqlLevel,
        aql_value: aqlValue,
        items,
        change_note: changeNote.trim(),
        supersedes: isNewVersion ? baseSpec?.id : undefined,
      } as any);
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
            {isNewVersion ? `${t("검사 기준서 새 버전 개정")} (v${baseSpec?.version} → v${(Number(baseSpec?.version) > 0 ? Number(baseSpec?.version) : 0) + 1})` : t("신규 검사 기준서 등록")}
          </h3>
          <button onClick={onClose} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-full">
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            {error && <div className="p-3 bg-rose-50 text-rose-600 rounded-lg">{error}</div>}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("품목 선택 *")}</label>
                <select
                  value={itemId}
                  disabled={isNewVersion}
                  onChange={(e) => {
                    const picked = catalogItems.find((it) => it.id === e.target.value);
                    setItemId(e.target.value);
                    if (picked) { setItemKey(picked.sku || picked.code || picked.id); setItemName(picked.name || ""); }
                  }}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600 disabled:opacity-60"
                >
                  <option value="">{catalogItems.length ? t("품목을 선택하세요") : t("등록된 품목 없음")}</option>
                  {catalogItems.map((it) => <option key={it.id} value={it.id}>{`${it.sku || it.code || it.id.slice(0, 8)} - ${it.name || ""}`}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("품목 식별키 (SKU/품번) *")}</label>
                <input
                  type="text"
                  value={itemKey}
                  onChange={(e) => setItemKey(e.target.value)}
                  disabled={isNewVersion}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600 disabled:opacity-60"
                  placeholder={t("예: SKU-SNS-001")}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-300">{t("품목 표시명 *")}</label>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg dark:bg-neutral-700 dark:border-neutral-600"
                  placeholder={t("예: 광학 센서 모듈")}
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
                  <option value={2.5}>{t("2.5% (권장)")}</option>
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

            <QmsSpecItemsEditor items={items} setItems={setItems} />
          </div>

          <div className="px-6 py-3 border-t border-neutral-100 dark:border-neutral-700 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 rounded-lg font-semibold">
              {t("취소")}
            </button>
            <button
              type="submit"
              disabled={saving || !itemId.trim() || !itemKey.trim() || !itemName.trim()}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold shadow-sm disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? t("저장 중...") : (!itemId.trim() || !itemKey.trim() || !itemName.trim()) ? t("선택하세요") : t("기준서 저장")}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
