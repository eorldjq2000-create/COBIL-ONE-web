"use client";

import React from "react";
import { Trash2 } from "lucide-react";
import { POItem } from "@/hooks/usePurchaseOrders";
import { useLanguage } from "@/contexts/LanguageContext";

interface POItemsTableProps {
  items: POItem[];
  submitting: boolean;
  onItemChange: (idx: number, field: keyof POItem, value: any) => void;
  onAddItem: () => void;
  onRemoveItem: (idx: number) => void;
}

export function POItemsTable({
  items,
  submitting,
  onItemChange,
  onAddItem,
  onRemoveItem,
}: POItemsTableProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
      <div className="flex justify-between items-center mb-3">
        <h4 className="font-bold text-sm text-neutral-800 dark:text-white">
          {t('구매 신청 품목 내역')}
        </h4>
        <button
          type="button"
          disabled={submitting}
          onClick={onAddItem}
          className="text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-3 py-1.5 rounded-lg font-semibold"
        >
          {t('품목 추가')}
        </button>
      </div>

      <div className="space-y-3">
        {items.map((item, idx) => (
          <div key={idx} className="flex flex-col md:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <input
                type="text"
                required
                disabled={submitting}
                value={item.item_name}
                onChange={(e) => onItemChange(idx, "item_name", e.target.value)}
                placeholder={t('자재명 입력')}
                className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
              />
            </div>
            <div className="w-full md:w-44">
              <input
                type="text"
                required
                disabled={submitting}
                value={item.sku_code}
                onChange={(e) => onItemChange(idx, "sku_code", e.target.value)}
                placeholder={t('SKU 코드')}
                className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-mono"
              />
            </div>
            <div className="w-full md:w-28">
              <input
                type="number"
                required
                min={1}
                disabled={submitting}
                value={item.qty}
                onChange={(e) => onItemChange(idx, "qty", e.target.value)}
                className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right"
              />
            </div>
            <div className="w-full md:w-36">
              <input
                type="number"
                required
                min={0}
                disabled={submitting}
                value={item.unit_price}
                onChange={(e) => onItemChange(idx, "unit_price", e.target.value)}
                className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right"
              />
            </div>
            <div className="w-full md:w-40 p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl text-right text-sm font-mono font-bold text-neutral-700 dark:text-neutral-300">
              {formatCurrency(item.qty * item.unit_price)}
            </div>
            {items.length > 1 && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => onRemoveItem(idx)}
                className="p-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl"
              >
                <Trash2 className="w-4.5 h-4.5" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
