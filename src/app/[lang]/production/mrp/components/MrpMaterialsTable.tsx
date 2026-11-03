"use client";

import React from 'react';
import { Building } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { vendorLabel, MrpMaterial } from './mrpView.logic';

/** MRP 전개 결과 — 자재별 총소요·순부족·MOQ·리드타임·발주추천일·비용 */
export default function MrpMaterialsTable({ materials }: { materials: MrpMaterial[] }) {
  const { t } = useLanguage();
  return (
          <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-slate-100 dark:bg-neutral-800/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-800 font-bold">
                  <tr>
                    <th className="p-3.5">{t('자재명 / 기본 공급사')}</th>
                    <th className="p-3.5 text-right">{t('총 소요(Gross)')}</th>
                    <th className="p-3.5 text-right">{t('현재고 / 입고예정')}</th>
                    <th className="p-3.5 text-right">{t('순부족(Net)')}</th>
                    <th className="p-3.5 text-right text-indigo-600 dark:text-indigo-400">{t('MOQ발주수량')}</th>
                    <th className="p-3.5 text-center">{t('리드타임')}</th>
                    <th className="p-3.5 text-center">{t('발주 추천일')}</th>
                    <th className="p-3.5 text-right">{t('단가')}</th>
                    <th className="p-3.5 text-right">{t('예상 비용')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-neutral-800">
                  {materials.map((m) => {
                    const label = vendorLabel(m);
                    return (
                      <tr key={m.itemId} className="hover:bg-slate-50 dark:hover:bg-neutral-850">
                        <td className="p-3.5">
                          <div className="font-bold text-slate-800 dark:text-white">{m.itemName}</div>
                          <div className="text-[11px] text-neutral-400 font-normal flex items-center gap-1">
                            <Building className="w-3 h-3" />
                            {label.unassigned ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                {t('거래처 미지정')}
                              </span>
                            ) : (
                              <span>{label.text}</span>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5 text-right font-mono text-slate-600 dark:text-neutral-400">{m.grossRequiredQty.toLocaleString()}{t('개')}</td>
                        <td className="p-3.5 text-right font-mono text-slate-500">
                          {m.currentStockQty.toLocaleString()}{t('개')} <span className="text-[10px] text-blue-500">(+{m.inFlightQty || 0})</span>
                        </td>
                        <td className="p-3.5 text-right font-bold font-mono">
                          <span className={m.netRequiredQty > 0 ? 'text-rose-500' : 'text-emerald-500'}>{m.netRequiredQty.toLocaleString()}{t('개')}</span>
                        </td>
                        <td className="p-3.5 text-right font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
                          {(m.moqRoundedQty ?? m.netRequiredQty).toLocaleString()}{t('개')}
                        </td>
                        <td className="p-3.5 text-center font-mono">
                          <span>{m.leadTimeDays || 3}{t('일')}</span>
                          {m.leadTimeAssumed && (
                            <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400 font-normal">({t('추정')})</span>
                          )}
                        </td>
                        <td className="p-3.5 text-center font-mono font-bold text-blue-600 dark:text-blue-400">{m.suggestedOrderDate || '-'}</td>
                        <td className="p-3.5 text-right font-mono text-slate-500">{m.unitPrice.toLocaleString()}{t('원')}</td>
                        <td className="p-3.5 text-right font-mono font-bold text-slate-800 dark:text-white">{m.estimatedCost.toLocaleString()}{t('원')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
  );
}
