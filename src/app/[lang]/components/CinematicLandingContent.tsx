"use client";

import React from 'react';
import dynamic from 'next/dynamic';
import { Globe } from 'lucide-react';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { LandingBackgroundMedia } from '../landing/LandingBackgroundMedia';
import { LandingCtaAndFooter } from '../landing/LandingCtaAndFooter';
import { LandingModulePanel } from '../landing/LandingModulePanel';
import { LandingPricingSection } from '../landing/LandingPricingSection';
import { useLandingNavigation } from '../landing/useLandingNavigation';
import { useLandingPrice } from '../landing/useLandingPrice';

const LandingDetailModals = dynamic(
  () => import('../landing/LandingDetailModals').then((mod) => mod.LandingDetailModals),
  { ssr: false }
);

export default function CinematicLandingContent() {
  const { t, lang, setLang } = useLanguage();
  const { isAutoScrapingReady } = useFeatureFlags();
  const basePrice = useLandingPrice();
  const {
    innerScrollRef,
    selectedCoreStrengthIdx,
    selectedModuleIdx,
    setSelectedCoreStrengthIdx,
    setSelectedModuleIdx,
    step,
  } = useLandingNavigation();

  return (
    <div className="relative w-screen h-screen bg-black text-white font-sans overflow-hidden select-none cursor-default">
      <div className="absolute top-6 right-6 z-[200] flex items-center gap-2 pointer-events-auto">
        <Globe className="w-4 h-4 text-white/80" />
        <select value={lang} onChange={event => setLang(event.target.value as any)} className="bg-black/40 border border-white/20 text-white text-xs pl-3 pr-7 py-1.5 rounded-lg backdrop-blur-md outline-none cursor-pointer hover:bg-black/60 transition-colors appearance-none" style={{ backgroundImage: "url(\"data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")", backgroundRepeat: 'no-repeat', backgroundPosition: 'right 6px center', backgroundSize: '12px' }}>
          <option value="KO" className="bg-zinc-900 text-white">KR - 한국어</option>
          <option value="EN" className="bg-zinc-900 text-white">EN - English</option>
          <option value="JP" className="bg-zinc-900 text-white">JP - 日本語</option>
          <option value="ZH" className="bg-zinc-900 text-white">ZH - 中文</option>
        </select>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'COBIL-ONE', applicationCategory: 'BusinessApplication', operatingSystem: 'Web, iOS, Android PWA', offers: { '@type': 'Offer', price: '10000', priceCurrency: 'KRW' }, description: '다국어 지원 글로벌 B2B SaaS ERP. 재고 오차율 0%, 월결산 70% 단축, IFRS 18 회계 기준 지원.' }) }} />
      <LandingBackgroundMedia step={step} t={t} />
      <LandingModulePanel innerScrollRef={innerScrollRef} onSelectModule={setSelectedModuleIdx} step={step} t={t} />
      <LandingPricingSection basePrice={basePrice} onSelectCoreStrength={setSelectedCoreStrengthIdx} onSelectModule={setSelectedModuleIdx} step={step} t={t} />
      <LandingCtaAndFooter lang={lang} step={step} t={t} />
      <LandingDetailModals isAutoScrapingReady={isAutoScrapingReady} lang={lang} onCloseCoreStrength={() => setSelectedCoreStrengthIdx(null)} onCloseModule={() => setSelectedModuleIdx(null)} selectedCoreStrengthIdx={selectedCoreStrengthIdx} selectedModuleIdx={selectedModuleIdx} t={t} />
      <style>{`.custom-scrollbar::-webkit-scrollbar { width: 5px; } .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255, 255, 255, 0.05); } .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(6, 182, 212, 0.5); border-radius: 10px; }`}</style>
    </div>
  );
}
