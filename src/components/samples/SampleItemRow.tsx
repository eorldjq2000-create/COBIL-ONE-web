'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SampleFormItem } from './types';

interface SampleItemRowProps {
  item: SampleFormItem;
  index: number;
  canRemove: boolean;
  onChange: (idx: number, field: keyof SampleFormItem, val: any) => void;
  onRemove: (idx: number) => void;
}

export default function SampleItemRow({ item, index, canRemove, onChange, onRemove }: SampleItemRowProps) {
  const { t } = useLanguage();

  return (
    <div className="flex gap-2 items-center">
      <input
        type="text"
        required
        placeholder={t('품목명')}
        value={item.item_name}
        onChange={(e) => onChange(index, 'item_name', e.target.value)}
        className="flex-1 px-3 py-1.5 border rounded-lg bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700"
      />
      <input
        type="number"
        min="1"
        required
        placeholder={t('수량')}
        value={item.qty}
        onChange={(e) => onChange(index, 'qty', e.target.value)}
        className="w-20 px-3 py-1.5 border rounded-lg bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700"
      />
      {canRemove && (
        <button type="button" onClick={() => onRemove(index)} className="p-1.5 text-neutral-400 hover:text-rose-500">
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
