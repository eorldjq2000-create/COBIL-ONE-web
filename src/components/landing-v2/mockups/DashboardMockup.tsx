'use client';

import React from 'react';
import {
  TrendingUp,
  Box,
  Settings,
  FileCheck,
  Building2,
  ChevronDown,
  Activity,
  Home,
  Search,
  Bell,
  Sliders,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export function DashboardMockup() {
  const { t } = useLanguage();

  return (
    <div
      role="img"
      aria-label={t('landing2.mockup.aria_label')}
      className="w-[896px] select-none rounded-3xl bg-zinc-950/80 p-6 md:p-8 border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.7)] backdrop-blur-2xl text-zinc-100 font-sans"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between pb-6 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center font-bold text-white text-sm shadow-[0_0_15px_rgba(123,57,252,0.5)]">
            C
          </div>
          <span className="font-bold tracking-tight text-white text-base">COBIL-ONE</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-purple-500/15 border border-purple-500/30 text-purple-300">
            {t('landing2.mockup.badge_sample')}
          </span>
          <div className="flex items-center gap-1 text-xs text-zinc-400 bg-white/5 px-3 py-1.5 rounded-lg border border-white/10">
            <Building2 className="w-3.5 h-3.5 text-purple-400" />
            <span>{t('landing2.mockup.branch')}</span>
            <ChevronDown className="w-3 h-3 ml-0.5" />
          </div>
        </div>
      </div>

      {/* Header Area */}
      <div className="pt-6 pb-5 flex items-center justify-between">
        <div>
          <p className="text-[11px] font-mono tracking-wider text-purple-400 uppercase font-semibold">
            DASHBOARD
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-white mt-0.5">
            {t('landing2.mockup.title')}
          </h2>
        </div>
      </div>

      {/* Hero Card: 회계 & 매출 */}
      <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-950/40 via-zinc-900/60 to-zinc-950/80 border border-purple-500/30 shadow-[0_8px_30px_rgba(123,57,252,0.15)] mb-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-purple-300">
            {t('landing2.mockup.hero_title')}
          </span>
          <span className="text-xs text-zinc-400">{t('landing2.mockup.sales_label')}</span>
        </div>
        <div className="mt-3 flex items-baseline justify-between">
          <span className="text-3xl font-extrabold tracking-tight text-white">
            {t('landing2.mockup.sales_value')}
          </span>
          <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/20">
            +18.4%
          </span>
        </div>
      </div>

      {/* 4 Cards Grid */}
      <div className="grid grid-cols-2 gap-4 mb-5">
        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/5 hover:border-purple-500/30 transition-colors">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400">
              <TrendingUp className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-zinc-200">{t('landing2.mockup.card_sales')}</span>
          </div>
          <p className="text-xs text-zinc-400">{t('landing2.mockup.card_sales_sub')}</p>
        </div>

        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/5 hover:border-purple-500/30 transition-colors">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400">
              <Box className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-zinc-200">{t('landing2.mockup.card_inventory')}</span>
          </div>
          <p className="text-xs text-zinc-400">{t('landing2.mockup.card_inventory_sub')}</p>
        </div>

        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/5 hover:border-purple-500/30 transition-colors">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400">
              <Settings className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-zinc-200">{t('landing2.mockup.card_mes')}</span>
          </div>
          <p className="text-xs text-zinc-400">{t('landing2.mockup.card_mes_sub')}</p>
        </div>

        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/5 hover:border-purple-500/30 transition-colors">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-400">
              <FileCheck className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-zinc-200">{t('landing2.mockup.card_approval')}</span>
          </div>
          <p className="text-xs text-zinc-400">{t('landing2.mockup.card_approval_sub')}</p>
        </div>
      </div>

      {/* Real-time Production Status */}
      <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 mb-5">
        <div className="flex items-center justify-between text-xs mb-2">
          <div className="flex items-center gap-1.5 font-medium text-zinc-300">
            <Activity className="w-3.5 h-3.5 text-purple-400 animate-pulse" />
            <span>{t('landing2.mockup.prod_status')}</span>
          </div>
          <span className="font-mono text-purple-300 font-bold">72%</span>
        </div>
        <div className="w-full h-2 rounded-full bg-white/5 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full w-[72%]" />
        </div>
      </div>

      {/* Bottom Nav Simulation */}
      <div className="pt-2 flex items-center justify-around text-xs text-zinc-400 border-t border-white/5">
        <div className="flex flex-col items-center gap-1 text-purple-400">
          <Home className="w-4 h-4" />
          <span className="text-[10px] font-medium">{t('landing2.mockup.nav_home')}</span>
        </div>
        <div className="flex flex-col items-center gap-1 hover:text-zinc-200">
          <Search className="w-4 h-4" />
          <span className="text-[10px]">{t('landing2.mockup.nav_search')}</span>
        </div>
        <div className="flex flex-col items-center gap-1 hover:text-zinc-200">
          <Bell className="w-4 h-4" />
          <span className="text-[10px]">{t('landing2.mockup.nav_alert')}</span>
        </div>
        <div className="flex flex-col items-center gap-1 hover:text-zinc-200">
          <Sliders className="w-4 h-4" />
          <span className="text-[10px]">{t('landing2.mockup.nav_settings')}</span>
        </div>
      </div>
    </div>
  );
}

export default DashboardMockup;
