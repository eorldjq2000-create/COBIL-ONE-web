"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { QmsSpecItem } from "@/lib/qms/qmsSpecTypes";

interface Props {
  items: QmsSpecItem[];
  setItems: React.Dispatch<React.SetStateAction<QmsSpecItem[]>>;
}

export function QmsSpecItemsEditor({ items, setItems }: Props) {
  const { t } = useLanguage();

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

  return (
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
  );
}
