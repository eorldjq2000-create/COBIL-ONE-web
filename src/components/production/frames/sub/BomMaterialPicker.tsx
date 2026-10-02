"use client";

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMasterItems, Item } from '@/hooks/useMasterItems';
import { Search, Tag } from 'lucide-react';

export interface SelectedMaterialPayload {
  name: string;
  sku_code?: string;
  unit?: string;
}

interface BomMaterialPickerProps {
  name: string;
  sku_code?: string;
  unit?: string;
  items?: Item[];
  onSelect: (payload: SelectedMaterialPayload) => void;
  onChangeName: (name: string) => void;
  placeholder?: string;
}

export default function BomMaterialPicker({
  name,
  sku_code,
  items: propsItems,
  onSelect,
  onChangeName,
  placeholder,
}: BomMaterialPickerProps) {
  const { t } = useLanguage();
  const { items: hookItems } = useMasterItems();
  const rawItems = propsItems || hookItems;

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // 창고별 중복 품목을 SKU 또는 이름 기준으로 1개씩만 집계
  const uniqueMasterItems = useMemo(() => {
    const seen = new Set<string>();
    const list: Item[] = [];

    for (const item of rawItems) {
      const key = (item.sku_code || item.item_name || '').trim().toUpperCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(item);
    }
    return list;
  }, [rawItems]);

  const filteredItems = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q) return uniqueMasterItems.slice(0, 15);

    return uniqueMasterItems
      .filter((item) => {
        const matchName = (item.item_name || '').toLowerCase().includes(q);
        const matchSku = (item.sku_code || '').toLowerCase().includes(q);
        return matchName || matchSku;
      })
      .slice(0, 15);
  }, [name, uniqueMasterItems]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectItem = (item: Item) => {
    onSelect({
      name: item.item_name,
      sku_code: item.sku_code ? item.sku_code.trim() : undefined,
      unit: item.unit || undefined,
    });
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative flex-1">
      <div className="flex items-center gap-1.5 w-full">
        <input
          placeholder={placeholder || t('자재명 검색 또는 직접 입력')}
          value={name}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChangeName(e.target.value);
            setIsOpen(true);
          }}
          className="flex-1 px-3 py-2 border-none rounded text-sm outline-none bg-transparent"
        />
        {sku_code && (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold
              bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded shrink-0"
            title={`SKU: ${sku_code}`}
          >
            <Tag className="w-3 h-3" />
            <span className="max-w-[100px] truncate">{sku_code}</span>
          </span>
        )}
      </div>

      {isOpen && filteredItems.length > 0 && (
        <div
          className="absolute left-0 top-full mt-1 w-full min-w-[280px] max-h-52 overflow-y-auto
            bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl
            shadow-xl z-50 p-1 divide-y divide-gray-100 dark:divide-neutral-800/50"
        >
          <div className="px-2.5 py-1 text-[11px] font-bold text-gray-400 flex items-center gap-1">
            <Search className="w-3 h-3" />
            <span>{t('품목 마스터에서 선택')}</span>
          </div>
          {filteredItems.map((item) => (
            <button
              key={`${item.sku_code || ''}-${item.item_name}-${item.id}`}
              type="button"
              onClick={() => handleSelectItem(item)}
              className="w-full text-left px-3 py-2 hover:bg-indigo-50 dark:hover:bg-neutral-800
                rounded-lg transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">
                  {item.item_name}
                </p>
                {item.sku_code && (
                  <p className="text-[10px] text-gray-400 truncate">
                    SKU: {item.sku_code}
                  </p>
                )}
              </div>
              {item.unit && (
                <span className="text-[11px] text-gray-500 font-medium shrink-0">
                  {item.unit}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
