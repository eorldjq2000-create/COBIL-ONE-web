'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { LayoutDashboard, ShoppingCart, Truck, Receipt, BookOpen } from 'lucide-react';

export function PortalBottomNav() {
  const { t } = useLanguage();
  const pathname = usePathname();

  const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
  const prefix = langMatch ? `/${langMatch[1]}` : '/ko';

  const items = [
    { href: `${prefix}/portal`, label: t('요약'), icon: LayoutDashboard, exact: true },
    { href: `${prefix}/portal/orders`, label: t('주문'), icon: ShoppingCart, exact: false },
    { href: `${prefix}/portal/shipments`, label: t('출하'), icon: Truck, exact: false },
    { href: `${prefix}/portal/invoices`, label: t('청구서'), icon: Receipt, exact: false },
    { href: `${prefix}/portal/ledger`, label: t('원장'), icon: BookOpen, exact: false },
  ];

  const isActive = (href: string, exact: boolean) => {
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  };

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5 h-14">
        {items.map((item) => {
          const active = isActive(item.href, item.exact);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px]">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
