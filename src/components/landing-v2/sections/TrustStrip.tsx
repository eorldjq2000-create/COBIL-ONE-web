'use client';

import React from 'react';
import {
  Package,
  WifiOff,
  ShieldCheck,
  HardDrive,
  Languages,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { MODULE_COUNT } from '@/data/landing/claims';
import Marquee from '../primitives/Marquee';

export function TrustStrip() {
  const { t } = useLanguage();

  const trustItems = [
    {
      id: 'modules',
      icon: Package,
      text: `${t('landing2.trust.modules_prefix')}${MODULE_COUNT}${t('landing2.trust.modules_suffix')}`,
    },
    {
      id: 'pwa',
      icon: WifiOff,
      text: t('landing2.trust.pwa'),
    },
    {
      id: 'mfa',
      icon: ShieldCheck,
      text: t('landing2.trust.mfa'),
    },
    {
      id: 'backup',
      icon: HardDrive,
      text: t('landing2.trust.backup'),
    },
    {
      id: 'lang',
      icon: Languages,
      text: t('landing2.trust.lang'),
    },
  ];

  return (
    <section
      aria-label="trust signals"
      className="w-full py-5 border-y border-white/10 relative overflow-hidden backdrop-blur-md"
      style={{ backgroundColor: 'var(--l-bg-2)' }}
    >
      <Marquee speedSec={22}>
        <div className="flex items-center gap-8 px-4">
          {trustItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-medium text-zinc-300 hover:text-white transition-colors"
              >
                <div className="p-1 rounded-md bg-purple-500/10 text-purple-400">
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <span>{item.text}</span>
                <span className="text-zinc-600 ml-4 font-mono select-none">/</span>
              </div>
            );
          })}
        </div>
      </Marquee>
    </section>
  );
}

export default TrustStrip;
