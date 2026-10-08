"use client";

import React from "react";
import { Item } from "@/hooks/useItemTable";
import { Edit2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getExpirationDays } from "@/components/inventory/item-table/getItemExpirationStatus";

interface ItemTableRowEditableCellsProps {
  item: Item;
  editingId: string | null;
  editField: string | null;
  editValue: string;
  setEditValue: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  handleDoubleClick: (item: Item, field: string) => void;
  handleSaveEdit: (item: Item, field: string, value: string) => void;
  handleKeyDown: (e: React.KeyboardEvent, item: Item) => void;
  clients: { id: string; name: string }[];
  folderType: "GENERAL" | "CONSUMABLE";
  folderId: string;
}

export default function ItemTableRowEditableCells({
  item,
  editingId,
  editField,
  editValue,
  setEditValue,
  inputRef,
  handleDoubleClick,
  handleSaveEdit,
  handleKeyDown,
  clients,
  folderType,
  folderId,
}: ItemTableRowEditableCellsProps) {
  const { t, formatCurrency } = useLanguage();
  const expiryDays = getExpirationDays(item.expiration_date);

  return (
    <>
      <td
        className="py-3 px-4 text-right cursor-pointer"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "price")}
      >
        {editingId === item.item_id && editField === "price" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "price", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-20 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center justify-end gap-1 text-neutral-600 dark:text-neutral-400 group-hover:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.price ? `${formatCurrency(item.price)}` : "-"}
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-right cursor-pointer"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "lead_time_days")}
      >
        {editingId === item.item_id && editField === "lead_time_days" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "lead_time_days", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-20 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center justify-end gap-1 text-neutral-600 dark:text-neutral-400 group-hover:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.lead_time_days !== undefined && item.lead_time_days !== null && item.lead_time_days !== ('' as any) ? `${item.lead_time_days}${t('inventory.plan.days') || '일'}` : "-"}
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-right cursor-pointer"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "moq")}
      >
        {editingId === item.item_id && editField === "moq" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "moq", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-20 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center justify-end gap-1 text-neutral-600 dark:text-neutral-400 group-hover:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.moq !== undefined && item.moq !== null && item.moq !== ('' as any) ? `${Number(item.moq).toLocaleString()}` : "-"}
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-neutral-500 font-mono text-xs cursor-pointer group/sku"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "sku_code")}
      >
        {editingId === item.item_id && editField === "sku_code" ? (
          <input
            ref={inputRef}
            type="text"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "sku_code", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-24 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center gap-1 group-hover/sku:text-blue-500">
            <span className="text-[10px] text-neutral-400 group-hover/sku:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.sku_code || "-"}
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-neutral-600 dark:text-neutral-400 text-sm cursor-pointer group/client"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "target_client")}
      >
        {editingId === item.item_id && editField === "target_client" ? (
          <select
            ref={(node) => {
              if (inputRef && 'current' in inputRef) {
                (inputRef as unknown as React.MutableRefObject<HTMLSelectElement | null>).current = node;
              }
            }}
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "target_client", editValue)}
            className="w-32 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          >
            <option value="">{t('거래처 선택 (없음)')}</option>
            {clients.map(c => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
        ) : (
          <div className="flex items-center gap-1 group-hover/client:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover/client:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.target_client || "-"}
          </div>
        )}
      </td>
      {(folderType === "CONSUMABLE" || folderId === "all") && (
        <td
          className="py-3 px-4 text-neutral-500 text-xs cursor-pointer group/exp"
          onClick={e => e.stopPropagation()}
          onDoubleClick={() => handleDoubleClick(item, "expiration_date")}
        >
          {editingId === item.item_id && editField === "expiration_date" ? (
            <input
              ref={inputRef}
              type="date"
              value={editValue}
              onChange={e => setEditValue(e.target.value)}
              onBlur={() => handleSaveEdit(item, "expiration_date", editValue)}
              onKeyDown={e => handleKeyDown(e, item)}
              className="p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
            />
          ) : (
            <div className="flex items-center gap-1 group-hover/exp:text-blue-500">
              <span className="text-[10px] text-neutral-400 group-hover/exp:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
              {item.expiration_date || "-"}
              {expiryDays !== null && expiryDays < 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400">
                  {t('inventory.expiry.expired') || '만료'}
                </span>
              )}
              {expiryDays !== null && expiryDays >= 0 && expiryDays <= 30 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
                  {(t('inventory.expiry.soon') || '임박') + ' D-' + expiryDays}
                </span>
              )}
            </div>
          )}
        </td>
      )}
    </>
  );
}
