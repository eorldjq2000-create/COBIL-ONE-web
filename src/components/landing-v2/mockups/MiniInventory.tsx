'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export function MiniInventory() {
  const { t } = useLanguage();

  const items = [
    { code: 'IC-7701', qty: '1,420', percent: '88%', status: 'green' },
    { code: 'PCB-302', qty: '380', percent: '42%', status: 'yellow' },
    { code: 'CAP-105', qty: '2,900', percent: '95%', status: 'green' },
  ];

  return (
    <div className="w-full rounded-xl bg-zinc-950/70 p-3 border border-white/5 font-mono text-[11px] text-zinc-300">
      <div className="flex justify-between pb-2 border-b border-white/5 text-[10px] text-zinc-500 font-sans">
        <span>{t('landing2.mini.inv_code')}</span>
        <span>{t('landing2.mini.inv_qty')}</span>
      </div>
      <div className="space-y-2 mt-2">
        {items.map((item) => (
          <div key={item.code} className="flex items-center justify-between">
            <span className="text-zinc-200">{item.code}</span>
            <div className="flex items-center gap-2">
              <span className="text-white font-semibold">{item.qty}</span>
              <div className="w-12 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full ${item.status === 'green' ? 'bg-emerald-400' : 'bg-amber-400'}`}
                  style={{ width: item.percent }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default MiniInventory;
