"use client";

import React from "react";
import { Item } from "@/hooks/useItemTable";
import { Plus, Minus, FileCheck, Trash2, History } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface ItemTableRowActionsProps {
  item: Item;
  setTransactionItem: (item: Item | null) => void;
  setTransactionType: (type: "IN" | "OUT") => void;
  setTxQty: (q: string) => void;
  setTxMemo: (m: string) => void;
  setOrderItem: (item: Item | null) => void;
  setOrderQty: (q: string) => void;
  setOrderClient: (c: string) => void;
  setItemToDelete: (item: Item | null) => void;
  setHistoryItem?: (item: Item | null) => void;
}

export default function ItemTableRowActions({
  item,
  setTransactionItem,
  setTransactionType,
  setTxQty,
  setTxMemo,
  setOrderItem,
  setOrderQty,
  setOrderClient,
  setItemToDelete,
  setHistoryItem,
}: ItemTableRowActionsProps) {
  const { t } = useLanguage();

  return (
    <div className="flex items-center justify-center gap-1">
      <button
        onClick={() => {
          setTransactionItem(item);
          setTransactionType("OUT");
          setTxQty("");
          setTxMemo("");
        }}
        className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors"
        title={t('출고')}
      >
        <Minus className="w-4 h-4" />
      </button>
      <button
        onClick={() => {
          setTransactionItem(item);
          setTransactionType("IN");
          setTxQty("");
          setTxMemo("");
        }}
        className="p-1 text-green-500 hover:bg-green-50 dark:hover:bg-green-950/40 rounded transition-colors"
        title={t('입고')}
      >
        <Plus className="w-4 h-4" />
      </button>
      <button
        onClick={() => {
          setOrderItem(item);
          setOrderQty("");
          setOrderClient(item.target_client || "");
        }}
        className="p-1 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded transition-colors"
        title={t('발주 상신')}
      >
        <FileCheck className="w-4 h-4" />
      </button>
      {setHistoryItem && (
        <button
          onClick={() => setHistoryItem(item)}
          className="p-1 text-neutral-500 hover:text-blue-600 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded transition-colors"
          title={t('이력')}
        >
          <History className="w-4 h-4" />
        </button>
      )}
      <button
        onClick={() => setItemToDelete(item)}
        className="p-1 text-neutral-400 hover:text-red-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded transition-colors"
        title={t('삭제')}
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
}
