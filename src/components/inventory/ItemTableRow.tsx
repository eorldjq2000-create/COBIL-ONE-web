"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Item } from "@/hooks/useItemTable";
import { formatPackQty } from "@/lib/inventory/packUnit";
import { Edit2 } from "lucide-react";
import ItemTableRowStatusBadge from "./item-table-row/ItemTableRowStatusBadge";
import ItemTableRowActions from "./item-table-row/ItemTableRowActions";
import ItemTableRowEditableCells from "./item-table-row/ItemTableRowEditableCells";

interface ItemTableRowProps {
  item: Item; index: number;
  selectedItemIds: Set<string>; setSelectedItemIds: (s: Set<string>) => void; setLastSelectedId: (id: string) => void;
  handleRowClick: (e: React.MouseEvent, itemId: string) => void;
  editingId: string | null; editField: string | null; editValue: string; setEditValue: (v: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  handleDoubleClick: (item: Item, field: string) => void;
  handleSaveEdit: (item: Item, field: string, value: string) => void;
  handleKeyDown: (e: React.KeyboardEvent, item: Item) => void;
  clients: { id: string; name: string }[];
  folderType: "GENERAL" | "CONSUMABLE"; folderId: string;
  setTransactionItem: (item: Item | null) => void; setTransactionType: (type: "IN" | "OUT") => void;
  setTxQty: (q: string) => void; setTxMemo: (m: string) => void;
  setOrderItem: (item: Item | null) => void; setOrderQty: (q: string) => void; setOrderClient: (c: string) => void;
  setItemToDelete: (item: Item | null) => void; setHistoryItem?: (item: Item | null) => void;
}

export default function ItemTableRow({
  item, selectedItemIds, setSelectedItemIds, setLastSelectedId, handleRowClick,
  editingId, editField, editValue, setEditValue, inputRef,
  handleDoubleClick, handleSaveEdit, handleKeyDown, clients, folderType, folderId,
  setTransactionItem, setTransactionType, setTxQty, setTxMemo,
  setOrderItem, setOrderQty, setOrderClient, setItemToDelete, setHistoryItem,
}: ItemTableRowProps) {
  const { t } = useLanguage();
  const itemWithHold = item as Item & { qc_hold_qty?: number; available?: number };
  const holdQty = Number(itemWithHold.qc_hold_qty || 0);
  const availQty = itemWithHold.available !== undefined ? itemWithHold.available : Math.max(0, item.quantity - holdQty);
  return (
    <tr
      onClick={(e) => handleRowClick(e, item.item_id)}
      className={`transition-colors group cursor-grab active:cursor-grabbing ${
        selectedItemIds.has(item.item_id) 
          ? 'bg-blue-50/85 dark:bg-blue-900/20' 
          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
      }`}
    >
      <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={selectedItemIds.has(item.item_id)}
          onChange={(e) => {
            const newSelected = new Set(selectedItemIds);
            if (e.target.checked) newSelected.add(item.item_id);
            else newSelected.delete(item.item_id);
            setSelectedItemIds(newSelected);
            setLastSelectedId(item.item_id);
          }}
          className="w-5 h-5 text-blue-600 rounded border-neutral-300 focus:ring-blue-500 cursor-pointer"
        />
      </td>
      <td className="py-3 px-4">
        <div className="font-bold text-neutral-900 dark:text-neutral-100">{item.item_name}</div>
        {(item.spec || item.location || item.item_type) && (
          <div className="flex items-center flex-wrap gap-1.5 mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            {item.item_type && (
              <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700">
                {item.item_type}
              </span>
            )}
            {item.spec && <span className="font-medium text-neutral-600 dark:text-neutral-300">{item.spec}</span>}
            {item.location && (
              <span className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 font-medium">
                📍 {item.location}
              </span>
            )}
          </div>
        )}
      </td>

      <ItemTableRowEditableCells
        item={item}
        editingId={editingId}
        editField={editField}
        editValue={editValue}
        setEditValue={setEditValue}
        inputRef={inputRef}
        handleDoubleClick={handleDoubleClick}
        handleSaveEdit={handleSaveEdit}
        handleKeyDown={handleKeyDown}
        clients={clients}
        folderType={folderType}
        folderId={folderId}
      />

      <td className="py-3 px-4 font-bold text-center">
        <ItemTableRowStatusBadge status={item.status} />
      </td>

      <td
        className="py-3 px-4 text-center cursor-pointer group/qty"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "quantity")}
      >
        {editingId === item.item_id && editField === "quantity" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "quantity", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-16 p-1 text-center border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none font-bold"
          />
        ) : (
          <div className="flex flex-col items-center">
            <div className="inline-flex items-center gap-1 font-extrabold text-neutral-900 dark:text-neutral-100 group-hover/qty:text-blue-500">
              <span>
                {formatPackQty(
                  item.quantity,
                  item.unit,
                  (item as Item & { pack_size?: number | null }).pack_size,
                  (item as Item & { pack_unit?: string | null }).pack_unit
                )}
              </span>
              <span className="text-xs font-normal text-neutral-400 opacity-0 group-hover/qty:opacity-100 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            </div>
            {holdQty > 0 && (
              <div className="flex items-center gap-1 mt-0.5 text-[11px]">
                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-semibold border border-amber-200 dark:border-amber-700">
                  {t('검사 보류')} {holdQty}
                </span>
                <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                  ({t('가용')} {availQty})
                </span>
              </div>
            )}
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-right cursor-pointer group/safety"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "safety_stock")}
      >
        {editingId === item.item_id && editField === "safety_stock" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "safety_stock", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-16 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center justify-end gap-1 text-neutral-500 dark:text-neutral-400 group-hover/safety:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover/safety:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.safety_stock} {item.unit || "개"}
          </div>
        )}
      </td>
      <td className="py-3 px-4 text-center" onClick={e => e.stopPropagation()}>
        <ItemTableRowActions
          item={item}
          setTransactionItem={setTransactionItem}
          setTransactionType={setTransactionType}
          setTxQty={setTxQty}
          setTxMemo={setTxMemo}
          setOrderItem={setOrderItem}
          setOrderQty={setOrderQty}
          setOrderClient={setOrderClient}
          setItemToDelete={setItemToDelete}
          setHistoryItem={setHistoryItem}
        />
      </td>
    </tr>
  );
}
