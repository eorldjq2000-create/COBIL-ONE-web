'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck, ArrowRight, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { getRouteLocale } from '@/utils/locale';
import Appear from '../primitives/Appear';
import ScaledFrame from '../primitives/ScaledFrame';
import HeroBackground from './HeroBackground';
import DashboardMockup from '../mockups/DashboardMockup';

interface HeroSectionProps {
  lang: string;
}

export function HeroSection({ lang }: HeroSectionProps) {
  const { t } = useLanguage();
  const routeLocale = getRouteLocale(lang);
  const registerHref = `/${routeLocale}/register`;

  return (
    <section
      id="hero"
      aria-labelledby="hero-heading"
      className="relative min-h-[90vh] md:min-h-screen flex items-center justify-center overflow-hidden pt-24 pb-16 md:pt-32 md:pb-24 px-4 sm:px-6 lg:px-8"
      style={{ backgroundColor: 'var(--l-bg)' }}
    >
      <HeroBackground />

      <div className="relative z-10 w-full max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
        {/* Left Column: Copy & CTAs (45% on desktop -> col-span-5) */}
        <div className="lg:col-span-5 flex flex-col items-start text-left">
          {/* Badge: 0ms */}
          <Appear delay={0} className="mb-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium bg-purple-500/10 border border-purple-500/25 text-purple-300 backdrop-blur-md shadow-[0_0_20px_rgba(123,57,252,0.2)]">
              <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
              <span>{t('landing2.hero.badge')}</span>
            </div>
          </Appear>

          {/* Headline H1: 120ms */}
          <Appear delay={120}>
            <h1
              id="hero-heading"
              className="text-3xl sm:text-4xl md:text-5xl lg:text-[2.75rem] font-extrabold tracking-tight text-white leading-[1.15]"
            >
              <span>{t('landing2.hero.h1_line1')}</span>
              <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-white via-purple-100 to-purple-400">
                {t('landing2.hero.h1_line2')}
              </span>
            </h1>
          </Appear>

          {/* Subtitle: 260ms */}
          <Appear delay={260} className="mt-5">
            <p className="text-base sm:text-lg text-zinc-400 leading-relaxed max-w-xl">
              {t('landing2.hero.sub')}
            </p>
          </Appear>

          {/* CTA Buttons: 400ms */}
          <Appear delay={400} className="mt-8 flex flex-wrap items-center gap-4 w-full sm:w-auto">
            <Link
              href={registerHref}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 shadow-[0_8px_30px_rgba(123,57,252,0.35)] hover:shadow-[0_8px_35px_rgba(123,57,252,0.5)] transition-all active:scale-95"
            >
              <span>{t('landing2.hero.cta_start')}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href="#pricing"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm text-zinc-300 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 transition-all active:scale-95"
            >
              <span>{t('landing2.hero.cta_pricing')}</span>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </a>
          </Appear>
        </div>

        {/* Right Column: Dashboard Mockup (55% on desktop -> col-span-7) */}
        <div className="lg:col-span-7 flex justify-center w-full">
          <Appear delay={460} className="hero-mockup-wrapper w-full flex justify-center">
            <ScaledFrame baseWidth={896} className="max-w-full">
              <DashboardMockup />
            </ScaledFrame>
          </Appear>
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
