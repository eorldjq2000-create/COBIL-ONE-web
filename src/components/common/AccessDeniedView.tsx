'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Home, Lock, LogIn, ShieldAlert } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface AccessDeniedViewProps {
  variant: '403' | '401';
}

const VARIANT_STYLES = {
  '403': {
    code: '403',
    Icon: ShieldAlert,
    badgeClass:
      'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400',
  },
  '401': {
    code: '401',
    Icon: Lock,
    badgeClass:
      'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400',
  },
} as const;

/**
 * Shared 403/401 access denied view with localized copy and navigation links.
 */
export function AccessDeniedView({ variant }: AccessDeniedViewProps) {
  const { t } = useLanguage();
  const params = useParams<{ lang?: string | string[] }>();
  const lang = typeof params?.lang === 'string' && params.lang ? params.lang : 'ko';
  const isForbidden = variant === '403';
  const { code, Icon, badgeClass } = VARIANT_STYLES[variant];

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
      <div className={`w-16 h-16 rounded-2xl border flex items-center justify-center mb-4 shadow-sm ${badgeClass}`}>
        <Icon className="w-8 h-8" />
      </div>

      <span className={`inline-flex items-center px-3 py-1 rounded-full border text-xs font-mono font-semibold mb-3 ${badgeClass}`}>
        {code}
      </span>

      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">
        {isForbidden ? t('접근 권한이 없습니다') : t('인증이 필요합니다')}
      </h1>

      <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mb-6 leading-relaxed">
        {isForbidden
          ? t('이 메뉴에 접근할 수 있는 권한이 없습니다. 관리자에게 문의하세요.')
          : t('로그인이 필요합니다.')}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          href={`/${lang}/dashboard`}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors shadow-sm flex items-center gap-2"
        >
          <Home className="w-4 h-4" />
          {t('대시보드로 이동')}
        </Link>
        <Link
          href={`/${lang}/login`}
          className="px-5 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-semibold text-sm transition-colors flex items-center gap-2"
        >
          <LogIn className="w-4 h-4" />
          {t('로그인 화면으로 돌아가기')}
        </Link>
      </div>
    </div>
  );
}

export default AccessDeniedView;
