"use client";

import React from "react";
import { Plus, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { AddItemFormFields } from "./add-item/AddItemFormFields";

export interface NewItemFormData {
  item_name: string;
  spec: string;
  location: string;
  item_type: string;
  sku_code: string;
  unit: string;
  quantity: number;
  price: number;
  safety_stock: number;
  max_stock: number;
  expiration_date: string;
  target_client: string;
}

interface AddItemFormProps {
  newItem: NewItemFormData;
  setNewItem: React.Dispatch<React.SetStateAction<NewItemFormData>>;
  isAddingItem: boolean;
  folderType: "GENERAL" | "CONSUMABLE";
  folderId?: string;
  clients: { id: string; name: string }[];
  onCancel: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function AddItemForm({
  newItem,
  setNewItem,
  isAddingItem,
  folderType,
  folderId,
  clients,
  onCancel,
  onSubmit,
}: AddItemFormProps) {
  const { t } = useLanguage();
  const showExpiration = folderType === "CONSUMABLE" || folderId === "all";

  return (
    <form onSubmit={onSubmit} className="bg-neutral-50 dark:bg-neutral-900/50 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-4 animate-in fade-in slide-in-from-top-4 duration-300">
      <div className="flex items-center justify-between">
        <h3 className="font-extrabold text-neutral-850 dark:text-neutral-200 text-sm flex items-center gap-1.5">
          <Plus className="w-4.5 h-4.5 text-blue-500" />
          {t('신규 자재 직접 등록')}
        </h3>
        <button type="button" onClick={onCancel} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-450">
          <X className="w-4 h-4" />
        </button>
      </div>

      <AddItemFormFields
        newItem={newItem}
        setNewItem={setNewItem}
        clients={clients}
        showExpiration={showExpiration}
      />

      <div className="flex justify-end gap-2.5 pt-2 border-t border-neutral-200 dark:border-neutral-850">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 text-neutral-700 dark:text-neutral-350 font-bold rounded-xl text-xs transition-colors"
        >
          {t('취소')}
        </button>
        <button
          type="submit"
          disabled={isAddingItem}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-colors shadow-md shadow-blue-500/20 disabled:opacity-50"
        >
          {isAddingItem ? t('등록 중...') : t('자재 추가')}
        </button>
      </div>
    </form>
  );
}
