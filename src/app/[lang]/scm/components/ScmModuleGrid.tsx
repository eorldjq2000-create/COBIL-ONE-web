'use client';

import React from 'react';
import {
  FileText,
  CheckSquare,
  Truck,
  RotateCcw,
  ClipboardCheck,
  ShieldAlert,
  Boxes,
  ArrowRight
} from 'lucide-react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';

export function ScmModuleGrid({ t }: { t: (key: string) => string }) {
  const router = useLocalizedRouter();

  const scmModules = [
    {
      title: '견적서 관리 (파이프라인)',
      desc: '고객 견적 작성, 리비전 이력 관리 및 1클릭 수주 전환',
      icon: FileText,
      href: '/orders/quotations',
      badge: '견적',
      color: 'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800'
    },
    {
      title: '수주 및 매출 관리',
      desc: '정식 수주 주문 승인 및 분할 출하 지시 연계',
      icon: Boxes,
      href: '/orders/sales-orders',
      badge: '수주',
      color: 'bg-purple-50 text-purple-600 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-800'
    },
    {
      title: '입고 및 검수',
      desc: '모바일 바코드 스캔 검수 및 입고 대장 가산',
      icon: CheckSquare,
      href: '/orders/inbound',
      badge: '입고',
      color: 'bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-800'
    },
    {
      title: '출하 및 배송추적 (바코드 검수)',
      desc: '웹캠 바코드 실시간 검수, 오출하 방지 및 거래명세표 인쇄',
      icon: Truck,
      href: '/orders/shipments',
      badge: '출하',
      color: 'bg-green-50 text-green-600 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800'
    },
    {
      title: '반품 / 회수 심사',
      desc: '불량품 회수 상태 제어 및 환불 회계 승인',
      icon: RotateCcw,
      href: '/orders/returns',
      badge: '반품',
      color: 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800'
    },
    {
      title: '재고 실사 / 조정',
      desc: '전산 실재고 차이분 잉여/감모 조정 전표',
      icon: ClipboardCheck,
      href: '/orders/inventory-audit',
      badge: '실사',
      color: 'bg-purple-50 text-purple-600 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-800'
    },
    {
      title: '품질 하자 클레임',
      desc: '부품 결함 심사 및 원천 제조사 클레임',
      icon: ShieldAlert,
      href: '/orders/quality-claims',
      badge: '품질',
      color: 'bg-red-50 text-red-600 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800'
    }
  ];

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
        <Boxes className="w-5 h-5 text-indigo-600" /> {t('SCM 물류 관리 주요 하위 기능')}
      </h2>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {scmModules.map((mod) => {
          const IconComp = mod.icon;
          return (
            <div 
              key={mod.href}
              onClick={() => router.push(mod.href)}
              className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-indigo-400 dark:hover:border-indigo-600 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className={`text-xs px-2.5 py-1 rounded-full font-bold border ${mod.color}`}>
                    {mod.badge}
                  </span>
                  <IconComp className="w-5 h-5 text-gray-400 group-hover:text-indigo-600 transition-colors" />
                </div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white group-hover:text-indigo-600 transition-colors">
                  {mod.title}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                  {mod.desc}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 dark:border-neutral-800 flex items-center justify-between text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                <span>{t('바로가기')}</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
