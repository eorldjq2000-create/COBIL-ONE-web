"use client";

import React, { use } from 'react';
import Link from 'next/link';
import { ChevronLeft, Building2 } from 'lucide-react';
import CompanyOverviewTab from '@/components/companies/overview/CompanyOverviewTab';

interface PageProps {
  params: Promise<{ code: string }>;
}

export default function CompanyDetailPage({ params }: PageProps) {
  const { code } = use(params);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/companies"
            className="p-2 text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
            title="고객사 목록으로 돌아가기"
          >
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/50 rounded-lg text-indigo-600 dark:text-indigo-400">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
                고객사 360 종합 개요
              </h1>
              <p className="text-xs text-neutral-500 font-mono mt-0.5">
                기업 코드: {code}
              </p>
            </div>
          </div>
        </div>

        <Link
          href="/companies"
          className="text-xs font-semibold px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg transition-colors"
        >
          목록으로 이동
        </Link>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <CompanyOverviewTab companyId={code} />
      </div>
    </div>
  );
}
