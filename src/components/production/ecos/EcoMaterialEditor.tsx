'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BomMaterial } from '@/lib/production/ecos/types';
import { Plus, Trash2 } from 'lucide-react';

interface EcoMaterialEditorProps {
  materials: BomMaterial[];
  onChange: (idx: number, field: keyof BomMaterial, val: string | number) => void;
  onAdd: () => void;
  onRemove: (idx: number) => void;
}

export default function EcoMaterialEditor({
  materials,
  onChange,
  onAdd,
  onRemove
}: EcoMaterialEditorProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="font-semibold text-neutral-800 dark:text-neutral-200">
          {t('변경 후 자재 명세 (새 버전 BOM)')}
        </label>
        <button
          type="button"
          onClick={onAdd}
          className="px-2 py-1 rounded bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-[11px] font-semibold flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          <span>{t('자재 추가')}</span>
        </button>
      </div>

      <div className="space-y-1.5 max-h-40 overflow-y-auto">
        {materials.map((mat, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <input
              type="text"
              value={mat.name}
              onChange={(e) => onChange(idx, 'name', e.target.value)}
              placeholder={t('자재명')}
              className="flex-2 px-2.5 py-1.5 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950"
              required
            />
            <input
              type="text"
              value={mat.sku_code || ''}
              onChange={(e) => onChange(idx, 'sku_code', e.target.value)}
              placeholder={t('SKU 코드')}
              className="flex-1 px-2.5 py-1.5 font-mono rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950"
            />
            <input
              type="number"
              step="any"
              value={mat.qty}
              onChange={(e) => onChange(idx, 'qty', Number(e.target.value))}
              placeholder={t('수량')}
              className="w-20 px-2.5 py-1.5 font-mono rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-right"
              required
            />
            <input
              type="text"
              value={mat.unit || '개'}
              onChange={(e) => onChange(idx, 'unit', e.target.value)}
              placeholder={t('단위')}
              className="w-16 px-2 py-1.5 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-center"
            />
            <button
              type="button"
              onClick={() => onRemove(idx)}
              disabled={materials.length <= 1}
              className="p-1.5 text-neutral-400 hover:text-red-500 disabled:opacity-30"
              aria-label={t('삭제')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
