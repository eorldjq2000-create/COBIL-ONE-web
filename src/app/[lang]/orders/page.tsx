import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { Package, TrendingUp, Users, Calendar, ArrowRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function OrdersDashboardPage() {
  const { t, formatCurrency } = useLanguage();

  return (
    <SubscriptionGuard moduleId="scm">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4 bg-gradient-to-r from-blue-500/20 via-indigo-500/10 to-transparent p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <div className="w-16 h-16 bg-white dark:bg-neutral-900 rounded-2xl flex items-center justify-center shadow-sm">
            <Package className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t('orders.title')}</h1>
            <p className="text-neutral-500">{t('orders.subtitle')}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-xl flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t('orders.totalAmount')}</h3>
            <div className="text-2xl font-bold text-neutral-900 dark:text-white">{formatCurrency(0)}</div>
          </div>
          
          <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center">
                <Package className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t('orders.newCount')}</h3>
            <div className="text-2xl font-bold text-neutral-900 dark:text-white">0건</div>
          </div>

          <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 rounded-xl flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t('orders.newClients')}</h3>
            <div className="text-2xl font-bold text-neutral-900 dark:text-white">0곳</div>
          </div>

          <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 rounded-xl flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
            </div>
            <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t('orders.pending')}</h3>
            <div className="text-2xl font-bold text-neutral-900 dark:text-white">0건</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-6 flex flex-col items-center justify-center min-h-[300px]">
             <div className="w-16 h-16 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center mb-4">
               <Package className="w-8 h-8 text-neutral-400" />
             </div>
             <p className="text-neutral-500 font-medium">{t('orders.noData')}</p>
             <p className="text-neutral-400 text-sm mt-1 mb-6">{t('orders.noDataDesc')}</p>
             <button className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl transition-colors shadow-sm shadow-indigo-600/20">
               {t('orders.create')}
             </button>
          </div>
          
          <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-6">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t('orders.clientTrend')}</h3>
              <button className="text-sm font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
                {t('orders.viewAll')} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-col items-center justify-center py-10">
               <p className="text-neutral-500 text-sm">{t('orders.noActivity')}</p>
            </div>
          </div>
        </div>
      </div>
    </SubscriptionGuard>
  );
}
