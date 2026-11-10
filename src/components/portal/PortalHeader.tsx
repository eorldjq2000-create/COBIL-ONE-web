'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { usePortal } from './PortalContext';
import { Building2, User, LogOut, ChevronDown } from 'lucide-react';

export function PortalHeader() {
  const { t } = useLanguage();
  const { me, logout } = usePortal();
  const pathname = usePathname();
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
  const prefix = langMatch ? `/${langMatch[1]}` : '/ko';

  const navItems = [
    { href: `${prefix}/portal`, label: t('요약'), exact: true },
    { href: `${prefix}/portal/orders`, label: t('주문'), exact: false },
    { href: `${prefix}/portal/shipments`, label: t('출하'), exact: false },
    { href: `${prefix}/portal/invoices`, label: t('청구서'), exact: false },
    { href: `${prefix}/portal/ledger`, label: t('원장'), exact: false },
  ];

  const isActive = (href: string, exact: boolean) => {
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  };

  const sellerName = me?.seller?.name || (me as any)?.company_name || '';
  const clientName = me?.client_name || (me as any)?.party_name || t('거래처');

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Company Name */}
          <div className="flex items-center gap-3">
            <Link href={`${prefix}/portal`} className="flex items-center gap-2.5">
              {me?.seller?.logo_data_url ? (
                <div className="relative w-8 h-8 rounded-lg overflow-hidden border border-neutral-200 dark:border-neutral-700">
                  <Image src={me.seller.logo_data_url} alt="Logo" fill className="object-cover" />
                </div>
              ) : (
                <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
                  <Building2 className="w-4 h-4" />
                </div>
              )}
              <div className="flex flex-col">
                {sellerName ? (
                  <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100 leading-tight">
                    {sellerName}
                  </span>
                ) : null}
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {t('거래처 조회 포털')}
                </span>
              </div>
            </Link>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active = isActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    active
                      ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 font-semibold'
                      : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-neutral-200 dark:hover:bg-neutral-800'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* User Account / Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setDropdownOpen((prev) => !prev)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs transition-colors"
            >
              <User className="w-3.5 h-3.5 text-neutral-500" />
              <span className="font-medium text-neutral-800 dark:text-neutral-200">{clientName} {t('님')}</span>
              <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
            </button>

            {dropdownOpen && (
              <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xl py-1 z-50 text-xs">
                <Link
                  href={`${prefix}/portal/account`}
                  onClick={() => setDropdownOpen(false)}
                  className="flex items-center gap-2 px-3.5 py-2 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <User className="w-3.5 h-3.5 text-neutral-500" />
                  <span>{t('계정 관리')}</span>
                </Link>
                <div className="border-t border-neutral-200 dark:border-neutral-800 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2 px-3.5 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-left"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('로그아웃')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
