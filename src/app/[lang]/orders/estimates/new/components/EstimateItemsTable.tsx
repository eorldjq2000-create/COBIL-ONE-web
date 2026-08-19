"use client";

import React from "react";
import { Plus, Trash2, Save } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Item, SelectedItem } from "../types";

interface EstimateItemsTableProps {
  items: Item[];
  selectedItems: SelectedItem[];
  onAddItem: () => void;
  onRemoveItem: (index: number) => void;
  onItemChange: (index: number, itemId: string) => void;
  onValueChange: (index: number, key: "qty" | "estimated_price", val: number) => void;
  totalAmount: number;
  onSubmit: () => void;
}

export function EstimateItemsTable({
  items,
  selectedItems,
  onAddItem,
  onRemoveItem,
  onItemChange,
  onValueChange,
  totalAmount,
  onSubmit,
}: EstimateItemsTableProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <>
      <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold text-slate-800 dark:text-white">
            {t("견적 대상 품목")}
          </h3>
          <button
            onClick={onAddItem}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50 rounded-xl text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-950/40 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t("품목 추가")}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[550px] text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                <th className="py-2">{t("품목명")}</th>
                <th className="py-2 w-28">{t("수량")}</th>
                <th className="py-2 w-40">{t("견적 단가")}</th>
                <th className="py-2 w-40">{t("합계")}</th>
                <th className="py-2 w-16"></th>
              </tr>
            </thead>
            <tbody>
              {selectedItems.map((item, index) => (
                <tr key={index} className="border-b border-slate-50 dark:border-slate-800/50">
                  <td className="py-3 pr-4">
                    <select
                      value={item.item_id}
                      onChange={(e) => onItemChange(index, e.target.value)}
                      className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2 py-1.5 text-sm"
                    >
                      <option value="">{t("품목을 선택하세요")}</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.item_name} {t("(표준가:")}
                          {(it.price || 0).toLocaleString()}
                          {t("원)")}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 pr-4">
                    <input
                      type="number"
                      value={item.qty}
                      min={1}
                      onChange={(e) => onValueChange(index, "qty", Number(e.target.value))}
                      className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2 py-1.5 text-sm"
                    />
                  </td>
                  <td className="py-3 pr-4">
                    <input
                      type="number"
                      value={item.estimated_price}
                      min={0}
                      onChange={(e) => onValueChange(index, "estimated_price", Number(e.target.value))}
                      className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2 py-1.5 text-sm"
                    />
                  </td>
                  <td className="py-3 font-semibold text-slate-800 dark:text-white">
                    {formatCurrency(item.qty * item.estimated_price)}
                  </td>
                  <td className="py-3 text-center">
                    <button
                      onClick={() => onRemoveItem(index)}
                      className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selectedItems.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            {t("추가된 견적 대상 품목이 없습니다. 우측 상단의 '품목 추가' 단추를 눌러주세요.")}
          </div>
        )}
      </div>

      <div className="flex justify-between items-center border-t border-slate-100 dark:border-slate-800 pt-6">
        <div>
          <span className="text-sm text-slate-400">{t("총 견적 금액")}</span>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
            {formatCurrency(totalAmount)}
          </div>
        </div>
        <button
          onClick={onSubmit}
          className="flex items-center space-x-2 px-6 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-md shadow-indigo-600/10 hover:bg-indigo-700 transition-colors"
        >
          <Save className="w-5 h-5" />
          <span>{t("견적서 발행")}</span>
        </button>
      </div>
    </>
  );
}
