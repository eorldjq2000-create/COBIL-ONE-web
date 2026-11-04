'use client';

import React from 'react';
import Link from 'next/link';
import { Sparkles, ArrowRight, UploadCloud } from 'lucide-react';

/**
 * 연동 옵션 미구독 안내 및 수동(엑셀 업로드) 유도 배너 (SPEC §4, PRD §1)
 * - 은행·부가세 화면에서 옵션 미구독 시 노출
 * - 기본은 자동 수집 안내, 옵션 미보유 시 수동 엑셀 업로드 안내
 */
export interface AddonRequiredNoticeProps {
  addonId: 'addon_hometax' | 'addon_bank';
  lang?: string;
  t: (key: string) => string;
  className?: string;
  onNavigateToBilling?: () => void;
}
export function AddonRequiredNotice({
  addonId,
  lang = 'ko',
  t,
  className = '',
  onNavigateToBilling,
}: AddonRequiredNoticeProps) {
  const isHometax = addonId === 'addon_hometax';
  const billingHref = `/${lang}/settings/billing`;

  return (
    <div
      role="alert"
      className={`p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/20 text-slate-800 dark:text-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${className}`}
    >
      <div className="flex items-start gap-3">
        <div className="p-2 bg-blue-600 text-white rounded-lg shrink-0 mt-0.5">
          <UploadCloud className="w-4 h-4" />
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('자동수집은 연동 옵션에서 켤 수 있습니다 — 지금은 엑셀 업로드')}
            </h4>
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded font-medium">
              <Sparkles className="w-3 h-3" />
              {isHometax ? t('홈택스 스크래핑') : t('통장 스크래핑')}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isHometax
              ? t('홈택스 자동수집 옵션을 구독하시면 매입·매출 세금계산서와 현금영수증이 자동으로 동기화됩니다.')
              : t('은행 계좌 자동수집 옵션을 구독하시면 등록된 계좌의 입출금 거래내역이 자동으로 동기화됩니다.')}
          </p>
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-2 pt-1 sm:pt-0">
        {onNavigateToBilling ? (
          <button
            type="button"
            onClick={onNavigateToBilling}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
          >
            <span>{t('연동 옵션 구독하기')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <Link
            href={billingHref}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
          >
            <span>{t('연동 옵션 구독하기')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
