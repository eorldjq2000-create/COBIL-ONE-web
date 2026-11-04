'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import SpotlightCard from '../primitives/SpotlightCard';
import {
  ShieldCheck,
  KeyRound,
  Building2,
  Server,
  Lock,
} from 'lucide-react';

interface SecurityCardItem {
  id: string;
  badgeKey: string;
  titleKey: string;
  descKey: string;
  dpaRef: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SECURITY_CARDS: SecurityCardItem[] = [
  {
    id: 'mfa',
    badgeKey: 'landing2.security.badge_mfa',
    titleKey: 'landing2.security.card1_title',
    descKey: 'landing2.security.card1_desc',
    dpaRef: 'DPA 제6조 ②',
    icon: ShieldCheck,
  },
  {
    id: 'audit',
    badgeKey: 'landing2.security.badge_audit',
    titleKey: 'landing2.security.card2_title',
    descKey: 'landing2.security.card2_desc',
    dpaRef: 'DPA 부속서 3 기록',
    icon: KeyRound,
  },
  {
    id: 'isolation',
    badgeKey: 'landing2.security.badge_isolation',
    titleKey: 'landing2.security.card3_title',
    descKey: 'landing2.security.card3_desc',
    dpaRef: 'DPA 부속서 3 접근통제',
    icon: Building2,
  },
  {
    id: 'backup',
    badgeKey: 'landing2.security.badge_backup',
    titleKey: 'landing2.security.card4_title',
    descKey: 'landing2.security.card4_desc',
    dpaRef: 'DPA 제10조 ③',
    icon: Server,
  },
  {
    id: 'crypto',
    badgeKey: 'landing2.security.badge_crypto',
    titleKey: 'landing2.security.card5_title',
    descKey: 'landing2.security.card5_desc',
    dpaRef: 'DPA 부속서 3 암호화',
    icon: Lock,
  },
];

export function SecuritySection() {
  const { t } = useLanguage();
  const tr = t;

  return (
    <section
      id="security"
      aria-labelledby="security-heading"
      className="w-full py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
    >
      <div className="text-center mb-16">
        <p className="text-xs font-mono uppercase tracking-widest text-purple-400 font-semibold mb-3">
          {t('landing2.security.tag')}
        </p>
        <h2
          id="security-heading"
          className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight mb-4"
        >
          {t('landing2.security.title')}
        </h2>
        <p className="text-zinc-400 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
          {t('landing2.security.sub')}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {SECURITY_CARDS.map((card, idx) => {
          const Icon = card.icon;
          const isWide = idx === 3 || idx === 4;
          return (
            <SpotlightCard
              key={card.id}
              className={`p-6 sm:p-8 flex flex-col justify-between border border-white/5 bg-zinc-950/60 ${
                isWide ? 'lg:col-span-1 md:col-span-1' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-6">
                  <div className="w-12 h-12 rounded-xl bg-purple-900/30 border border-purple-700/40 flex items-center justify-center text-purple-400">
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-mono font-medium px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-zinc-300">
                    {tr(card.badgeKey)}
                  </span>
                </div>

                <h3 className="text-xl font-bold text-white mb-3 tracking-tight">
                  {tr(card.titleKey)}
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  {tr(card.descKey)}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-white/5 flex items-center justify-between text-xs text-zinc-500 font-mono">
                <span>{card.dpaRef}</span>
                <span className="text-purple-400/80 font-bold">100% COMPLIANT</span>
              </div>
            </SpotlightCard>
          );
        })}
      </div>
    </section>
  );
}

export default SecuritySection;
