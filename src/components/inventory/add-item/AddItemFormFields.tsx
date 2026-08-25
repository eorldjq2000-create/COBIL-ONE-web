"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { NewItemFormData } from "../AddItemForm";

interface AddItemFormFieldsProps {
  newItem: NewItemFormData;
  setNewItem: React.Dispatch<React.SetStateAction<NewItemFormData>>;
  clients: { id: string; name: string }[];
  showExpiration: boolean;
}

export function AddItemFormFields({
  newItem,
  setNewItem,
  clients,
  showExpiration,
}: AddItemFormFieldsProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* 1행: 품명 / 규격 / 품목구분 */}
      <div>
        <label htmlFor="additem-name" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('품명 *')}</label>
        <input id="additem-name"
          required
          type="text"
          placeholder={t('자재명 입력')}
          value={newItem.item_name}
          onChange={e => setNewItem(prev => ({ ...prev, item_name: e.target.value }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
      </div>
      <div>
        <label htmlFor="additem-spec" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('규격 (Spec)')}</label>
        <input id="additem-spec"
          type="text"
          placeholder={t('예: M4*10, 500ml, 10T')}
          value={newItem.spec || ""}
          onChange={e => setNewItem(prev => ({ ...prev, spec: e.target.value }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
      </div>
      <div>
        <label htmlFor="additem-type" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('품목 구분 *')}</label>
        <select id="additem-type"
          value={newItem.item_type || "원자재"}
          onChange={e => setNewItem(prev => ({ ...prev, item_type: e.target.value }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 font-bold"
        >
          <option value="원자재">{t('원자재')}</option>
          <option value="부자재">{t('부자재')}</option>
          <option value="반제품">{t('반제품')}</option>
          <option value="완제품">{t('완제품')}</option>
          <option value="상품">{t('상품')}</option>
          <option value="소모품">{t('소모품')}</option>
        </select>
      </div>

      {/* 2행: 바코드 / 단위 / 보관위치 */}
      <div>
        <label htmlFor="additem-sku" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('바코드/SKU')}</label>
        <input id="additem-sku"
          type="text"
          placeholder={t('바코드 스캔 또는 입력')}
          value={newItem.sku_code}
          onChange={e => setNewItem(prev => ({ ...prev, sku_code: e.target.value }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
      </div>
      <div>
        <label htmlFor="additem-unit" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('단위 *')}</label>
        <select id="additem-unit"
          required
          value={newItem.unit}
          onChange={e => setNewItem(prev => ({ ...prev, unit: e.target.value }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        >
          <option value={t('개')}>{t('개')}</option>
          <option value="BOX">BOX</option>
          <option value="EA">EA</option>
          <option value="kg">kg</option>
          <option value="g">g</option>
          <option value="L">L</option>
          <option value="ml">ml</option>
          <option value="m">m</option>
          <option value="cm">cm</option>
          <option value="set">set</option>
          <option value="roll">roll</option>
        </select>
      </div>
      <div>
        <label htmlFor="additem-loc" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('보관 위치 (Location)')}</label>
        <input id="additem-loc"
          type="text"
          placeholder={t('예: A-01-03, 냉장1호')}
          value={newItem.location || ""}
          onChange={e => setNewItem(prev => ({ ...prev, location: e.target.value }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
      </div>

      {/* 3행: 초기수량 / 단가 / 안전재고 */}
      <div>
        <label htmlFor="additem-qty" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('초기 수량 *')}</label>
        <input id="additem-qty"
          required
          type="number"
          min="0"
          value={newItem.quantity}
          onChange={e => setNewItem(prev => ({ ...prev, quantity: Number(e.target.value) }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
      </div>
      <div>
        <label htmlFor="additem-price" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('단가 (원)')}</label>
        <input id="additem-price"
          type="number"
          min="0"
          value={newItem.price}
          onChange={e => setNewItem(prev => ({ ...prev, price: Number(e.target.value) }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
      </div>
      <div>
        <label htmlFor="additem-safety" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('안전 재고 수량 *')}</label>
        <input id="additem-safety"
          required
          type="number"
          min="0"
          value={newItem.safety_stock}
          onChange={e => setNewItem(prev => ({ ...prev, safety_stock: Number(e.target.value) }))}
          className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
      </div>

      {/* 4행: 주요 납품 거래처 / 유통기한 */}
      <div>
        <label htmlFor="additem-client" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('주요 납품 거래처')}</label>
        <select id="additem-client"
          value={newItem.target_client || ""}
          onChange={e => setNewItem(prev => ({ ...prev, target_client: e.target.value }))}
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
          <label htmlFor="additem-exp" className="block text-xs font-bold text-neutral-500 mb-1.5">{t('유통기한')}</label>
          <input id="additem-exp"
            type="date"
            value={newItem.expiration_date || ""}
            onChange={e => setNewItem(prev => ({ ...prev, expiration_date: e.target.value }))}
            className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-neutral-850 dark:text-neutral-100"
          />
        </div>
      )}
    </div>
  );
}
