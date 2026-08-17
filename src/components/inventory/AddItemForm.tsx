"use client";

import React from "react";
import { Plus, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AddItemFormProps {
  newItem: {
    item_name: string;
    sku_code: string;
    quantity: number;
    price: number;
    unit: string;
    safety_stock: number;
    max_stock: number;
    expiration_date: string;
    target_client: string;
  };
  setNewItem: React.Dispatch<React.SetStateAction<any>>;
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
          {t('신규 자재 직접 등록')}</h3>
        <button type="button" onClick={onCancel} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-450">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label htmlFor="additemform-input-1" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('품명 *')}</label>
          <input id="additemform-input-1"
            required
            type="text"
            placeholder={t('자재명 입력')}
            value={newItem.item_name}
            onChange={e => setNewItem((prev: any) => ({ ...prev, item_name: e.target.value }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <div>
          <label htmlFor="additemform-input-2" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('바코드/SKU')}</label>
          <input id="additemform-input-2"
            type="text"
            placeholder={t('바코드 스캔 또는 입력')}
            value={newItem.sku_code}
            onChange={e => setNewItem((prev: any) => ({ ...prev, sku_code: e.target.value }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <div>
          <label htmlFor="additemform-select-3" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('단위 *')}</label>
          <select id="additemform-select-3"
            required
            value={newItem.unit}
            onChange={e => setNewItem((prev: any) => ({ ...prev, unit: e.target.value }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          >
            <option value={t('개')}>{t('개')}</option>
            <option value="BOX">BOX</option>
            <option value="kg">kg</option>
            <option value="g">g</option>
            <option value="L">L</option>
            <option value="ml">ml</option>
            <option value="m">m</option>
            <option value="cm">cm</option>
            <option value="set">set</option>
          </select>
        </div>
        <div>
          <label htmlFor="additemform-input-4" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('초기 수량 *')}</label>
          <input id="additemform-input-4"
            required
            type="number"
            min="0"
            value={newItem.quantity}
            onChange={e => setNewItem((prev: any) => ({ ...prev, quantity: Number(e.target.value) }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <div>
          <label htmlFor="additemform-input-5" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('단가 (원)')}</label>
          <input id="additemform-input-5"
            type="number"
            min="0"
            value={newItem.price}
            onChange={e => setNewItem((prev: any) => ({ ...prev, price: Number(e.target.value) }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <div>
          <label htmlFor="additemform-input-6" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('안전 재고 수량 *')}</label>
          <input id="additemform-input-6"
            required
            type="number"
            min="0"
            value={newItem.safety_stock}
            onChange={e => setNewItem((prev: any) => ({ ...prev, safety_stock: Number(e.target.value) }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <div>
          <label htmlFor="additemform-input-7" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('최대 재고 수량 (0은 설정 안 함)')}</label>
          <input id="additemform-input-7"
            type="number"
            min="0"
            value={newItem.max_stock}
            onChange={e => setNewItem((prev: any) => ({ ...prev, max_stock: Number(e.target.value) }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <div>
          <label htmlFor="additemform-select-8" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('주요 납품 거래처')}</label>
          <select id="additemform-select-8"
            value={newItem.target_client}
            onChange={e => setNewItem((prev: any) => ({ ...prev, target_client: e.target.value }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 font-bold"
          >
            <option value="">{t('선택 안 함')}</option>
            {clients.map(c => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
        </div>
        {showExpiration && (
          <div>
            <label htmlFor="additemform-input-9" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('유통기한')}</label>
            <input id="additemform-input-9"
              type="date"
              value={newItem.expiration_date}
              onChange={e => setNewItem((prev: any) => ({ ...prev, expiration_date: e.target.value }))}
              className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-neutral-850 dark:text-neutral-100"
            />
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2.5 pt-2 border-t border-neutral-200 dark:border-neutral-850">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 text-neutral-700 dark:text-neutral-350 font-bold rounded-xl text-xs transition-colors"
        >
          {t('취소')}</button>
        <button
          type="submit"
          disabled={isAddingItem}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-colors shadow-md shadow-blue-500/20 disabled:opacity-50"
        >
          {isAddingItem ? "등록 중..." : "자재 추가"}
        </button>
      </div>
    </form>
  );
}
