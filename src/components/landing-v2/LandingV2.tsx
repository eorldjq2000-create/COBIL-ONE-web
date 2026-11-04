'use client';

import React from 'react';
import './landing.css';
import HeroSection from './sections/HeroSection';
import TrustStrip from './sections/TrustStrip';
import ModuleBento from './sections/ModuleBento';
import FlowSection from './sections/FlowSection';
import SecuritySection from './sections/SecuritySection';
import PricingSection from './sections/PricingSection';
import FinalCtaFooter from './sections/FinalCtaFooter';

interface LandingV2Props {
  lang: string;
}

export function LandingV2({ lang }: LandingV2Props) {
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

      {/* 4. Flow Section */}
      <FlowSection />

      {/* 5. Security Section */}
      <SecuritySection />

      {/* 6. Pricing Section */}
      <PricingSection lang={lang} />

      {/* 7. Final CTA & Footer */}
      <FinalCtaFooter lang={lang} />
    </div>
  );
}

export default LandingV2;
