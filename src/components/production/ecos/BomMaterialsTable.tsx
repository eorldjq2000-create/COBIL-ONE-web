'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BomMaterial } from '@/lib/production/ecos/types';
import { Layers } from 'lucide-react';

interface BomMaterialsTableProps {
  materials: BomMaterial[];
}

export default function BomMaterialsTable({ materials }: BomMaterialsTableProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs font-bold text-neutral-700 dark:text-neutral-300">
        <Layers className="w-4 h-4 text-blue-500" />
        <span>{t('자재 명세서(BOM)')} ({materials?.length || 0}{t('개 자재')})</span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-neutral-100 dark:border-neutral-800">
        <table className="w-full text-xs text-left">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 font-semibold border-b border-neutral-100 dark:border-neutral-800">
            <tr>
              <th className="p-3">{t('자재명')}</th>
              <th className="p-3 font-mono">{t('SKU 코드')}</th>
              <th className="p-3 text-right">{t('소요 수량')}</th>
              <th className="p-3 text-center">{t('단위')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {(materials || []).map((m, idx) => (
              <tr key={idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                <td className="p-3 font-medium">{m.name}</td>
                <td className="p-3 font-mono text-neutral-400">{m.sku_code || '-'}</td>
                <td className="p-3 text-right font-mono font-bold text-blue-600">{m.qty}</td>
                <td className="p-3 text-center text-neutral-400">{m.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
