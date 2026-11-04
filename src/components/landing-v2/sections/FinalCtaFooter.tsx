'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { BUSINESS_INFO } from '@/lib/legal/businessInfo';
import { ArrowRight } from 'lucide-react';

interface FinalCtaFooterProps {
  lang: string;
}

export function FinalCtaFooter({ lang }: FinalCtaFooterProps) {
  const { t } = useLanguage();
  const registerHref = `/${lang}/register`;
  const termsHref = `/${lang}/terms`;
  const privacyHref = `/${lang}/privacy`;
  const refundHref = `/${lang}/refund`;

  return (
    <footer
      id="footer"
      aria-labelledby="footer-heading"
      className="w-full relative overflow-hidden pt-20 pb-16"
    >
      <h2 id="footer-heading" className="sr-only">
        {t('landing2.slots.footer_title')}
      </h2>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 mb-24 relative z-10">
        <div className="liquid-glass rounded-3xl p-8 sm:p-12 text-center relative overflow-hidden">
          <div className="max-w-2xl mx-auto">
            <h3 className="text-2xl sm:text-4xl font-black text-white tracking-tight mb-4">
              {t('landing2.footer.cta_title')}
            </h3>
            <p className="text-zinc-400 text-sm sm:text-base mb-8 leading-relaxed">
              {t('landing2.footer.cta_sub')}
            </p>
            <Link
              href={registerHref}
              className="inline-flex items-center gap-2 px-8 py-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-base transition-all duration-200 shadow-xl shadow-purple-600/30 active:scale-95"
            >
              <span>{t('landing2.hero.cta_start')}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>

      <div
        className="absolute inset-x-0 bottom-0 h-96 overflow-hidden pointer-events-none opacity-40 z-0"
        aria-hidden="true"
      >
        <div className="footer-dot-drift footer-dots absolute inset-0 w-[200%] h-full" />
      </div>

      <div className="w-full overflow-hidden select-none pointer-events-none mb-12 relative z-10">
        <div
          className="text-center font-black tracking-tighter text-white/[0.06] whitespace-nowrap leading-[0.78]"
          style={{ fontSize: 'clamp(58px, 11.1vw, 214px)' }}
        >
          COBIL-ONE
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-xs text-zinc-400 border-t border-white/5 pt-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
          <div>
            <p className="text-white font-bold mb-2">
              {BUSINESS_INFO.companyName}
            </p>
            <p className="mb-1">
              {t('landing2.footer.ceo_label')}: {BUSINESS_INFO.ceoName} |{' '}
              {t('landing2.footer.biznum_label')}: {BUSINESS_INFO.businessNumber}
            </p>
            <p className="mb-1">
              {t('landing2.footer.mailorder_label')}: {BUSINESS_INFO.mailOrderReportNumber}
            </p>
            <p className="leading-relaxed">
              {t('landing2.footer.address_label')}: {BUSINESS_INFO.address}
            </p>
          </div>

          <div>
            <p className="text-white font-bold mb-2">
              {t('landing2.footer.cs_title')}
            </p>
            <p className="mb-1">
              {t('landing2.footer.email_label')}: {BUSINESS_INFO.customerCenter.email}
            </p>
            <p className="mb-1">
              {t('landing2.footer.phone_label')}: {BUSINESS_INFO.customerCenter.phone}
            </p>
            <p className="leading-relaxed">
              {t('landing2.footer.hours_label')}: {BUSINESS_INFO.customerCenter.operatingHours}
            </p>
          </div>

          <div>
            <p className="text-white font-bold mb-2">
              {t('landing2.footer.policy_title')}
            </p>
            <ul className="space-y-2">
              <li>
                <Link href={termsHref} className="hover:text-white transition-colors">
                  {t('landing2.footer.link_terms')}
                </Link>
              </li>
              <li>
                <Link href={privacyHref} className="hover:text-white transition-colors font-semibold">
                  {t('landing2.footer.link_privacy')}
                </Link>
              </li>
              <li>
                <Link href={refundHref} className="hover:text-white transition-colors">
                  {t('landing2.footer.link_refund')}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-4 font-mono text-[11px] text-zinc-500">
          <span>&copy; {new Date().getFullYear()} COBIL. All rights reserved.</span>
          <span>ENTERPRISE CLOUD ERP SYSTEM</span>
        </div>
      </div>
    </footer>
  );
}

export default FinalCtaFooter;
