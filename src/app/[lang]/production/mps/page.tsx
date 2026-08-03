"use client";

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Factory, CalendarClock, Box, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMpsOrders } from '@/hooks/useMpsOrders';

export default function MpsDashboardPage() {
  const { t, formatCurrency } = useLanguage();
  const { orders, loading, handleCreateRouting } = useMpsOrders();

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <Factory className="h-6 w-6 text-purple-500" />{t('page.mps.title')}
          </h1>
          <p className="text-sm text-gray-500 mt-1">{t('page.mps.desc')}</p>
        </div>
        <button onClick={handleCreateRouting} className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs shadow-sm transition">
          {t('page.mps.confirm')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-gray-500 flex items-center gap-1"><CalendarClock className="h-4 w-4" />{t('page.mps.weeklyQuota')}</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-gray-900 dark:text-white font-mono">{orders.reduce((acc, o) => acc + o.quantity, 0).toLocaleString()} <span className="text-sm font-normal text-gray-500">EA</span></div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-red-500 flex items-center gap-1"><Box className="h-4 w-4" />{t('page.mps.materialRisk')}</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-red-600 font-mono">{orders.filter(o => o.status === '자재부족').length} <span className="text-sm font-normal text-gray-500">{t('page.mps.count')}</span></div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-orange-500 flex items-center gap-1"><Factory className="h-4 w-4" />{t('page.mps.capacityExceeded')}</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-orange-600 font-mono">{orders.filter(o => o.status === '캐파초과').length} <span className="text-sm font-normal text-gray-500">{t('page.mps.count')}</span></div></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base font-extrabold">{t('page.mps.schedule')}</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3 py-4"><div className="h-14 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /></div>
          ) : orders.length === 0 ? (
            <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
              <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('page.mps.noData')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-xs text-neutral-500 uppercase bg-neutral-50 dark:bg-neutral-800 font-extrabold">
                  <tr>
                    <th className="py-3 px-4">{t('page.mps.orderNo')}</th>
                    <th className="py-3 px-4">{t('page.mps.product')}</th>
                    <th className="py-3 px-4 text-right">{t('page.mps.targetQty')}</th>
                    <th className="py-3 px-4">{t('page.mps.dueDate')}</th>
                    <th className="py-3 px-4 text-right">{t('page.mps.materialStatus')}</th>
                    <th className="py-3 px-4 text-center">{t('page.mps.status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                  {orders.map((o) => (
                    <tr key={o.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-3.5 px-4 font-bold text-neutral-900 dark:text-white">{o.order_number}</td>
                      <td className="py-3.5 px-4 font-bold text-indigo-600 dark:text-indigo-400">{o.product}</td>
                      <td className="py-3.5 px-4 text-right font-bold">{o.quantity.toLocaleString()} EA</td>
                      <td className="py-3.5 px-4 text-neutral-500">{o.dueDate}</td>
                      <td className="py-3.5 px-4 text-right">{o.requiredMaterial.toLocaleString()} / <span className="font-bold text-emerald-600">{o.availableMaterial.toLocaleString()}</span></td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-black ${o.status === '가능' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
                          {o.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
