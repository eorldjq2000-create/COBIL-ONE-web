"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { CrpHeatmapCell } from '@/lib/production/crp/types';

interface CrpHeatmapProps {
  workcenters: string[];
  buckets: string[];
  cells: CrpHeatmapCell[];
  selectedCell: CrpHeatmapCell | null;
  onSelectCell: (cell: CrpHeatmapCell) => void;
}

export default function CrpHeatmap({
  workcenters,
  buckets,
  cells,
  selectedCell,
  onSelectCell,
}: CrpHeatmapProps) {
  const { t } = useLanguage();

  const cellMap = new Map<string, CrpHeatmapCell>();
  for (const c of cells) {
    cellMap.set(`${c.workcenter}__${c.bucket}`, c);
  }

  const getStatusBadgeClass = function (status: CrpHeatmapCell['status']) {
    if (status === 'OVERLOAD') {
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800';
    }
    if (status === 'WARNING') {
      return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800';
    }
    return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800';
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-neutral-800 dark:bg-neutral-800/60 dark:text-slate-300">
          <tr>
            <th className="min-w-[120px] px-4 py-3 font-semibold">{t('작업장')}</th>
            {buckets.map((b) => {
              const sample = cells.find((c) => c.bucket === b);
              const label = sample?.bucket_label || b;
              return (
                <th key={b} className="px-3 py-3 text-center font-semibold">
                  {label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
          {workcenters.length === 0 ? (
            <tr>
              <td colSpan={buckets.length + 1} className="py-8 text-center text-slate-400">
                {t('조회된 능력계획 데이터가 없습니다.')}
              </td>
            </tr>
          ) : (
            workcenters.map((wc) => (
              <tr key={wc} className="hover:bg-slate-50/50 dark:hover:bg-neutral-800/30">
                <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100">
                  {wc}
                </td>
                {buckets.map((b) => {
                  const key = `${wc}__${b}`;
                  const cell = cellMap.get(key);
                  if (!cell) {
                    return (
                      <td key={b} className="px-3 py-2 text-center text-slate-300">
                        -
                      </td>
                    );
                  }

                  const isSelected =
                    selectedCell?.workcenter === cell.workcenter &&
                    selectedCell?.bucket === cell.bucket;
                  const badgeClass = getStatusBadgeClass(cell.status);

                  return (
                    <td key={b} className="px-3 py-2 text-center">
                      <button
                        onClick={function () {
                          onSelectCell(cell);
                        }}
                        className={`w-16 rounded-md border py-1 font-mono text-xs font-semibold transition-all hover:scale-105 ${badgeClass} ${
                          isSelected ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                        }`}
                      >
                        {cell.util}%
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
