'use client';

import dynamic from 'next/dynamic';
import React from 'react';

const ModalLoadingFallback = () => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
    <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3 border border-slate-200 dark:border-slate-800">
      <div className="w-10 h-10 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
      <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">화면 구성 요소를 불러오는 중...</span>
    </div>
  </div>
);

export const DynamicBarcodeScannerModal = dynamic(
  () => import('@/components/BarcodeScannerModal'),
  {
    ssr: false,
    loading: () => <ModalLoadingFallback />,
  }
);

export const DynamicSalesOrderDetailModal = dynamic(
  () => import('@/components/SCM/SalesOrderDetailModal').then((mod) => mod.SalesOrderDetailModal),
  {
    ssr: false,
    loading: () => <ModalLoadingFallback />,
  }
);
