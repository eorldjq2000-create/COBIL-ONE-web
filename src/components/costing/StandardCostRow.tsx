'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { StandardCostItem } from '@/lib/costing/types';
import { formatKrw } from './costFormatters';

interface StandardCostRowProps {
  item: StandardCostItem;
}

export function StandardCostRow({ item }: StandardCostRowProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      <tr className="border-b transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="text-slate-400 hover:text-slate-600"
              aria-label={expanded ? t('접기') : t('펼치기')}
            >
              {expanded ? '▼' : '▶'}
            </button>
            <span>{item.item_name}</span>
            {item.missing_price_count > 0 && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {t('단가 확인 필요')}
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-right">{formatKrw(item.material_cost)}</td>
        <td className="px-4 py-3 text-right">{formatKrw(item.labor_cost)}</td>
        <td className="px-4 py-3 text-right">{formatKrw(item.overhead_cost)}</td>
        <td className="px-4 py-3 text-right font-bold text-indigo-600 dark:text-indigo-400">
          {formatKrw(item.total_cost)}
        </td>
      </tr>

      {expanded && (
        <tr className="bg-slate-50/70 dark:bg-slate-800/40">
          <td colSpan={5} className="px-8 py-3 text-xs">
            <div className="space-y-3">
              <div>
                <p className="mb-1 font-semibold text-slate-700 dark:text-slate-300">
                  {t('투입 자재 구성 (BOM)')}
                </p>
                {item.materials.length === 0 ? (
                  <p className="text-slate-400">{t('등록된 자재가 없습니다.')}</p>
                ) : (
                  <ul className="list-inside list-disc space-y-1 text-slate-600 dark:text-slate-400">
                    {item.materials.map((m, idx) => (
                      <li key={idx}>
                        {m.name} {m.qty}
                        {m.unit || '개'} × {formatKrw(m.unit_cost)} = {formatKrw(m.total_cost)}
                        {m.is_fallback && (
                          <span className="ml-1 text-amber-600">
                            ({t('최근 단가 적용')})
                          </span>
                        )}
                        {m.has_missing_price && (
                          <span className="ml-1 text-rose-500 font-medium">
                            ({t('단가 없음')})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {item.routings.length > 0 && (
                <div>
                  <p className="mb-1 font-semibold text-slate-700 dark:text-slate-300">
                    {t('공정 및 노무 (Routing)')}
                  </p>
                  <ul className="list-inside list-disc space-y-1 text-slate-600 dark:text-slate-400">
                    {item.routings.map((r, idx) => (
                      <li key={idx}>
                        {r.station_name} {r.standard_hours}{t('시간')} × {formatKrw(r.labor_rate)} = {formatKrw(r.labor_cost)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
