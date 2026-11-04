"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, Trash2 } from 'lucide-react';

export interface FormMaterial {
  item_id: string;
  item_name: string;
  sku_code: string;
  qty_per_unit: number;
}

interface Props {
  materials: FormMaterial[];
  onChange: (mats: FormMaterial[]) => void;
}

export function SubcontractMaterialFormRows({ materials, onChange }: Props) {
  const { t } = useLanguage();

  const addRow = () => {
    onChange([...materials, { item_id: `mat-${Date.now()}`, item_name: '', sku_code: '', qty_per_unit: 1 }]);
  };

  const removeRow = (idx: number) => {
    onChange(materials.filter((_, i) => i !== idx));
  };

  return (
    <div>
      <div className="flex items-center justify-between pb-1">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('사급 자재 목록')}</span>
        <button type="button" onClick={addRow} className="flex items-center text-xs text-blue-600 hover:underline">
          <Plus className="mr-1 h-3.5 w-3.5" />
          {t('자재 추가')}
        </button>
      </div>
      <div className="max-h-32 space-y-2 overflow-y-auto">
        {materials.map((m, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <input
              type="text"
              placeholder={t('자재명')}
              value={m.item_name}
              onChange={(e) => {
                const copy = [...materials];
                copy[idx].item_name = e.target.value;
                if (!copy[idx].sku_code) copy[idx].sku_code = e.target.value;
                onChange(copy);
              }}
              className="flex-1 rounded border px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="number"
              placeholder={t('1개당 소요량')}
              min="0.001"
              step="any"
              value={m.qty_per_unit}
              onChange={(e) => {
                const copy = [...materials];
                copy[idx].qty_per_unit = Number(e.target.value);
                onChange(copy);
              }}
              className="w-24 rounded border px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            {materials.length > 1 && (
              <button type="button" onClick={() => removeRow(idx)} className="text-rose-500 hover:text-rose-700">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
