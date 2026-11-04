'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { Database, Users, Layers, Check, ArrowRight } from 'lucide-react';
import SpotlightCard from '../primitives/SpotlightCard';
import { useLandingPrice } from './useLandingPrice';

interface PricingSectionProps {
  lang: string;
}

const CORE_STRENGTHS = [
  {
    icon: Database,
    titleKey: 'landing.step3.card1.title',
    descKey: 'landing.step3.card1.desc',
  },
  {
    icon: Users,
    titleKey: 'landing.step3.card2.title',
    descKey: 'landing.step3.card2.desc',
  },
  {
    icon: Layers,
    titleKey: 'landing.step3.card3.title',
    descKey: 'landing.step3.card3.desc',
  },
];

const PLATFORM_FEATURES = [
  'landing2.pricing.feat_unlimited',
  'landing2.pricing.feat_cloud',
  'landing2.pricing.feat_security',
  'landing2.pricing.feat_support',
];

export function PricingSection({ lang }: PricingSectionProps) {
  const { t } = useLanguage();
  const tr = t;
  const basePrice = useLandingPrice();
  const formattedPrice = new Intl.NumberFormat('ko-KR').format(basePrice);
  const registerHref = `/${lang}/register`;

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="w-full py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <div className="text-center mb-16">
        <p className="text-xs font-mono uppercase tracking-widest text-purple-400 font-semibold mb-3">
          {t('landing2.pricing.tag')}
        </p>
        <h2
          id="pricing-heading"
          className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight mb-4"
        >
          {t('landing2.pricing.title')}
        </h2>
        <p className="text-zinc-400 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
          {t('landing2.pricing.sub')}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Pricing Hero Card */}
        <SpotlightCard className="lg:col-span-7 p-8 sm:p-10 border border-purple-500/30 bg-zinc-950/80 relative">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-900/40 border border-purple-700/50 text-purple-300 text-xs font-bold mb-6">
            <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
            {t('landing.step3.free_trial')}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4 mb-6">
            <div>
              <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {t('landing.step3.base_platform')}
              </h3>
              <p className="text-sm text-zinc-400 mt-1">
                {t('landing.step3.core_module')}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <span className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                {formattedPrice}
                {t('landing2.currency_won')}
              </span>
              <span className="text-sm text-zinc-400 block sm:inline ml-1 font-mono">
                / {t('landing2.pricing.per_month')}
              </span>
            </div>
          </div>

          <div className="h-px bg-white/10 my-6" />

          <ul className="space-y-3 mb-8">
            {PLATFORM_FEATURES.map((key) => (
              <li key={key} className="flex items-center gap-3 text-sm text-zinc-300">
                <div className="w-5 h-5 rounded-full bg-purple-900/40 border border-purple-600/40 flex items-center justify-center text-purple-400 shrink-0">
                  <Check className="w-3.5 h-3.5" />
                </div>
                <span>{tr(key)}</span>
              </li>
            ))}
          </ul>

          <Link
            href={registerHref}
            className="w-full py-4 px-6 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-base flex items-center justify-center gap-2 transition-all duration-200 shadow-lg shadow-purple-600/20 active:scale-[0.99]"
          >
            <span>{t('landing2.hero.cta_start')}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </SpotlightCard>

        {/* 3 Core Strengths Cards Column */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {CORE_STRENGTHS.map((item) => {
            const Icon = item.icon;
            return (
              <SpotlightCard
                key={item.titleKey}
                className="p-6 border border-white/5 bg-zinc-950/60 transition-all duration-200 hover:-translate-y-0.5"
              >
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-purple-400 shrink-0 mt-0.5">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-white mb-1">
                      {tr(item.titleKey)}
                    </h4>
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      {tr(item.descKey)}
                    </p>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      </div>

      <div className="text-center mt-12 text-xs text-zinc-500 font-mono">
        {t('landing2.pricing.vat_notice')}
      </div>
    </section>
  );
}

export default PricingSection;
