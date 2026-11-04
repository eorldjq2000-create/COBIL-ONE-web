'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { MODULE_DATA } from '@/data/landingModules';
import { LandingDetailModals } from '@/app/[lang]/landing/LandingDetailModals';
import SpotlightCard from '../primitives/SpotlightCard';
import MiniInventory from '../mockups/MiniInventory';
import MiniScm from '../mockups/MiniScm';
import MiniMes from '../mockups/MiniMes';
import MiniSales from '../mockups/MiniSales';
import MiniFinance from '../mockups/MiniFinance';
import MiniHr from '../mockups/MiniHr';
import MiniApproval from '../mockups/MiniApproval';
import MiniAi from '../mockups/MiniAi';

interface ModuleBentoProps {
  lang: string;
}

const MINI_MOCKUPS = [
  MiniInventory,
  MiniScm,
  MiniMes,
  MiniSales,
  MiniFinance,
  MiniHr,
  MiniApproval,
  MiniAi,
];

export function ModuleBento({ lang }: ModuleBentoProps) {
  const { t } = useLanguage();
  const tr = t;
  const [selectedModuleIdx, setSelectedModuleIdx] = useState<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const handleOpen = (idx: number, e: React.MouseEvent<HTMLButtonElement>) => {
    triggerRef.current = e.currentTarget;
    setSelectedModuleIdx(idx);
  };

  const handleClose = () => {
    setSelectedModuleIdx(null);
    setTimeout(() => {
      triggerRef.current?.focus();
    }, 50);
  };

  useEffect(() => {
    if (selectedModuleIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedModuleIdx]);

  return (
    <section
      id="bento"
      aria-labelledby="bento-heading"
      className="w-full py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <div className="text-center max-w-3xl mx-auto mb-16">
        <p className="text-xs font-mono uppercase tracking-wider text-purple-400 font-semibold mb-3">
          CORE MODULES
        </p>
        <h2
          id="bento-heading"
          className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight"
        >
          {t('landing2.bento.title')}
        </h2>
        <p className="mt-4 text-sm sm:text-base text-zinc-400 leading-relaxed">
          {t('landing2.bento.sub')}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {MODULE_DATA.map((mod, idx) => {
          const Icon = mod.icon;
          const MiniComponent = MINI_MOCKUPS[idx] || MiniInventory;
          const isSpan2 = idx === 0 || idx === 3 || idx === 6 || idx === 7;
          const colSpanClass = isSpan2 ? 'lg:col-span-2' : 'lg:col-span-1';

          return (
            <SpotlightCard
              key={mod.id}
              className={`p-6 flex flex-col justify-between border border-white/10 hover:border-purple-500/40 transition-colors ${colSpanClass}`}
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-[11px] text-zinc-500">
                    M{mod.id}
                  </span>
                </div>

                <h3 className="text-lg font-bold text-white mb-2">
                  {tr(mod.titleKey)}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed mb-6 line-clamp-2">
                  {tr(mod.descKey)}
                </p>

                <div className="mb-6">
                  <MiniComponent />
                </div>
              </div>

              <div className="pt-4 border-t border-white/5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => handleOpen(idx, e)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-400 hover:text-purple-300 transition-colors focus:outline-none focus:underline"
                >
                  <span>{t('landing2.bento.detail')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </SpotlightCard>
          );
        })}
      </div>

      <LandingDetailModals
        isAutoScrapingReady={false}
        lang={lang}
        onCloseCoreStrength={() => {}}
        onCloseModule={handleClose}
        selectedCoreStrengthIdx={null}
        selectedModuleIdx={selectedModuleIdx}
        t={t}
      />
    </section>
  );
}

export default ModuleBento;
