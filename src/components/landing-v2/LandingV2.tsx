'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import './landing.css';
import HeroSection from './sections/HeroSection';
import TrustStrip from './sections/TrustStrip';
import ModuleBento from './sections/ModuleBento';

interface LandingV2Props {
  lang: string;
}

export function LandingV2({ lang }: LandingV2Props) {
  const { t } = useLanguage();

  return (
    <div
      data-landing
      className="min-h-screen text-zinc-100 overflow-x-hidden selection:bg-purple-500/30 selection:text-white"
      style={{ backgroundColor: 'var(--l-bg)' }}
    >
      {/* 1. Hero Section */}
      <HeroSection lang={lang} />

      {/* 2. Trust Strip */}
      <TrustStrip />

      {/* 3. Module Bento */}
      <ModuleBento lang={lang} />

      {/* 4. Flow Section Slot (for LANDING-3) */}
      <section
        id="flow"
        aria-labelledby="flow-heading"
        className="w-full py-16 px-4 max-w-7xl mx-auto border-t border-white/5 opacity-80"
      >
        <div className="text-center">
          <p className="text-xs font-mono uppercase tracking-wider text-purple-400 font-semibold mb-2">
            WORKFLOW
          </p>
          <h2 id="flow-heading" className="text-2xl font-bold text-zinc-300">
            {t('landing2.slots.flow_title')}
          </h2>
        </div>
      </section>

      {/* 5. Security Section Slot (for LANDING-3) */}
      <section
        id="security"
        aria-labelledby="security-heading"
        className="w-full py-16 px-4 max-w-7xl mx-auto border-t border-white/5 opacity-80"
      >
        <div className="text-center">
          <p className="text-xs font-mono uppercase tracking-wider text-purple-400 font-semibold mb-2">
            SECURITY & TRUST
          </p>
          <h2 id="security-heading" className="text-2xl font-bold text-zinc-300">
            {t('landing2.slots.security_title')}
          </h2>
        </div>
      </section>

      {/* 6. Pricing Section Slot (for LANDING-3) */}
      <section
        id="pricing"
        aria-labelledby="pricing-heading"
        className="w-full py-16 px-4 max-w-7xl mx-auto border-t border-white/5 opacity-80"
      >
        <div className="text-center">
          <p className="text-xs font-mono uppercase tracking-wider text-purple-400 font-semibold mb-2">
            PRICING
          </p>
          <h2 id="pricing-heading" className="text-2xl font-bold text-zinc-300">
            {t('landing2.slots.pricing_title')}
          </h2>
        </div>
      </section>

      {/* 7. Final CTA & Footer Slot (for LANDING-3) */}
      <footer
        id="footer"
        aria-labelledby="footer-heading"
        className="w-full py-16 px-4 max-w-7xl mx-auto border-t border-white/10 text-center opacity-80"
      >
        <h2 id="footer-heading" className="sr-only">
          {t('landing2.slots.footer_title')}
        </h2>
        <div className="text-xs text-zinc-500 font-mono">
          COBIL-ONE &copy; 2026. All rights reserved.
        </div>
      </footer>
    </div>
  );
}

export default LandingV2;
