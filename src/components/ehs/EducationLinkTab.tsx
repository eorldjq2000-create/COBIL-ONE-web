'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { GraduationCap, ArrowUpRight, BookOpen, Clock, Users } from 'lucide-react';
import Link from 'next/link';

export default function EducationLinkTab() {
  const { t } = useLanguage();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-indigo-500" />
            <span>{t('산업안전보건 교육 이력')}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t('중대재해처벌법 및 산업안전보건법 제29조: 근로자 정기 및 특별 안전보건교육 이수 관리')}
          </p>
        </div>
        <Link
          href="/hr/education"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm"
        >
          <span>{t('인사 교육(HR) 바로가기')}</span>
          <ArrowUpRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-border bg-card space-y-2">
          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-semibold text-sm">
            <Clock className="w-4 h-4" />
            <span>{t('정기 안전보건교육')}</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t('생산직 매분기 6시간 이상, 사무직 매분기 3시간 이상 필수 이수')}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card space-y-2">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
            <Users className="w-4 h-4" />
            <span>{t('채용 시 교육')}</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t('신규 채용 근로자 작업 배치 전 8시간 이상(일용직 1시간) 교육')}
          </p>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card space-y-2">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-semibold text-sm">
            <BookOpen className="w-4 h-4" />
            <span>{t('특별 안전교육')}</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t('밀폐공간, 크레인, 화학물질 등 40개 유해·위험작업 종사자 16시간 이상')}
          </p>
        </div>
      </div>

      <div className="p-5 rounded-xl border border-indigo-100 bg-indigo-50/60 dark:border-indigo-950 dark:bg-indigo-950/20 text-xs text-muted-foreground space-y-2">
        <h4 className="font-semibold text-foreground text-sm flex items-center gap-2">
          <span>{t('법정의무교육 & 안전보건 이수 현황')}</span>
        </h4>
        <p className="leading-relaxed">
          {t('안전보건 교육 기록은 인사(HR) 모듈의 법정의무교육 시스템과 연동되어 통합 관리됩니다.')}
        </p>
        <div className="pt-2">
          <Link
            href="/hr/education"
            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
          >
            <span>{t('인사 교육 관리 페이지에서 전사 직원 이수 명단 확인하기')}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
