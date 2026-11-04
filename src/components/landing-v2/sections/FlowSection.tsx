'use client';

import React, { useEffect, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  FileText,
  CheckCircle2,
  Truck,
  Receipt,
  CreditCard,
  ArrowRight,
} from 'lucide-react';

interface FlowStep {
  num: string;
  titleKey: string;
  descKey: string;
  route: string;
  icon: React.ComponentType<{ className?: string }>;
}

const FLOW_STEPS: FlowStep[] = [
  {
    num: '01',
    titleKey: 'landing2.flow.step1_title',
    descKey: 'landing2.flow.step1_desc',
    route: '/orders/quotations',
    icon: FileText,
  },
  {
    num: '02',
    titleKey: 'landing2.flow.step2_title',
    descKey: 'landing2.flow.step2_desc',
    route: '/orders/sales-orders',
    icon: CheckCircle2,
  },
  {
    num: '03',
    titleKey: 'landing2.flow.step3_title',
    descKey: 'landing2.flow.step3_desc',
    route: '/orders/shipments',
    icon: Truck,
  },
  {
    num: '04',
    titleKey: 'landing2.flow.step4_title',
    descKey: 'landing2.flow.step4_desc',
    route: '/finance/tax-finance',
    icon: Receipt,
  },
  {
    num: '05',
    titleKey: 'landing2.flow.step5_title',
    descKey: 'landing2.flow.step5_desc',
    route: '/finance/journal-entries',
    icon: CreditCard,
  },
];

export function FlowSection() {
  const { t } = useLanguage();
  const tr = t;
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const supportsViewTimeline =
      typeof CSS !== 'undefined' &&
      CSS.supports &&
      CSS.supports('animation-timeline', 'view()');

    if (supportsViewTimeline) return;

    const cards = el.querySelectorAll('.flow-step-card');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 }
    );

    cards.forEach((card) => observer.observe(card));

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <section
      id="flow"
      aria-labelledby="flow-heading"
      className="w-full py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <div className="text-center mb-16">
        <p className="text-xs font-mono uppercase tracking-widest text-purple-400 font-semibold mb-3">
          {t('landing2.flow.tag')}
        </p>
        <h2
          id="flow-heading"
          className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight mb-4"
        >
          {t('landing2.flow.title')}
        </h2>
        <p className="text-zinc-400 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
          {t('landing2.flow.sub')}
        </p>
      </div>

      <div
        ref={containerRef}
        className="grid grid-cols-1 md:grid-cols-5 gap-4 relative"
      >
        {FLOW_STEPS.map((step, idx) => {
          const Icon = step.icon;
          return (
            <div key={step.num} className="relative flex flex-col items-center">
              <div className="flow-step-card flow-rotating-border w-full h-full p-6 bg-zinc-950/80 border border-white/5 flex flex-col justify-between transition-all duration-300 hover:border-purple-500/40 hover:-translate-y-1">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-mono font-bold text-purple-400 tracking-wider">
                      STEP {step.num}
                    </span>
                    <div className="w-10 h-10 rounded-xl bg-purple-950/40 border border-purple-800/40 flex items-center justify-center text-purple-300">
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>
                  <h3 className="text-lg font-bold text-white mb-2 tracking-tight">
                    {tr(step.titleKey)}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed mb-4">
                    {tr(step.descKey)}
                  </p>
                </div>
                <div className="pt-3 border-t border-white/5">
                  <span className="text-[11px] font-mono text-zinc-500 block truncate">
                    {step.route}
                  </span>
                </div>
              </div>

              {idx < FLOW_STEPS.length - 1 && (
                <div
                  className="hidden md:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 text-purple-400/60"
                  aria-hidden="true"
                >
                  <ArrowRight className="w-4 h-4" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default FlowSection;
