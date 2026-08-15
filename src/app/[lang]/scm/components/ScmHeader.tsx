'use client';

import React from 'react';
import { Package, Truck, FileText, CheckSquare } from 'lucide-react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';

interface ScmHeaderProps {
  onOpenTrackingModal: () => void;
  t: (key: string) => string;
}

export function ScmHeader({ onOpenTrackingModal, t }: ScmHeaderProps) {
  const router = useLocalizedRouter();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 rounded-xl text-indigo-600">
          <Package className="w-7 h-7" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 dark:text-white tracking-tight">{t('스마트 SCM & 물류 메인 대시보드')}</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('입고, 출하, 배송추적, 반품 및 재고실사 통합 관리 센터')}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button 
          onClick={onOpenTrackingModal}
          className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
        >
          <Truck className="w-4 h-4" /> {t('배송 추적')}
        </button>
        <button 
          onClick={() => router.push('/orders/estimates')}
          className="px-3.5 py-2.5 bg-neutral-800 hover:bg-neutral-900 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
        >
          <FileText className="w-4 h-4" /> {t('견적서 관리함')}
        </button>
        <button 
          onClick={() => router.push('/orders/inbound/inspect')}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
        >
          <CheckSquare className="w-4 h-4" /> {t('바코드 검수 실행')}
        </button>
        <button 
          onClick={() => router.push('/orders/shipments/new')}
          className="px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
        >
          <Truck className="w-4 h-4" /> {t('출하 지시서 작성')}
        </button>
      </div>
    </div>
  );
}
