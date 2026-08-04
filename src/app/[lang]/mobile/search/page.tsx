"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { Search, Lock, Box, LayoutDashboard, Briefcase, ChevronRight, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';

const ALL_SEARCHABLE_MODULES = [
  { id: 'finance', icon: Briefcase, titleKey: '스마트 회계 & 자금', descKey: '전표 및 장부 관리' },
  { id: 'sales', icon: LayoutDashboard, titleKey: '영업 및 수주', descKey: '수주/발주 및 거래처 관리' },
  { id: 'warehouse', icon: Box, titleKey: '창고 및 재고', descKey: '자재 입출고 현황' },
  { id: 'scm', icon: Box, titleKey: '스마트 SCM & 물류', descKey: '배송 및 물류 추적' },
  { id: 'hr', icon: Box, titleKey: '인사 & 급여대장', descKey: '근태 및 급여 관리' },
];

export default function MobileSearch() {
  const { t, lang } = useLanguage();
  const { appUser } = useAuth();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [showPaywall, setShowPaywall] = useState<string | null>(null);

  const filteredModules = ALL_SEARCHABLE_MODULES.filter(m => 
    t(m.titleKey).toLowerCase().includes(query.toLowerCase()) || 
    t(m.descKey).toLowerCase().includes(query.toLowerCase())
  );

  const handleModuleClick = (moduleId: string) => {
    // Check permission or active modules
    const hasModuleAccess = appUser?.role === 'master' || appUser?.role === 'admin' || (appUser?.activeModules && appUser.activeModules[moduleId]?.status === 'ACTIVE');
    
    if (!hasModuleAccess && appUser?.role !== 'master' && appUser?.role !== 'admin') {
      setShowPaywall(moduleId);
    } else {
      router.push(`/${lang}/${moduleId}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 font-jakarta pb-28 p-5 space-y-6">
      <div className="pt-2">
        <h1 className="text-2xl font-black tracking-tight text-neutral-900 dark:text-white mb-4">{t('통합 검색')}</h1>
        
        {/* Search Input */}
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-neutral-400" />
          </div>
          <input
            type="text"
            className="block w-full pl-10 pr-4 py-3.5 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm shadow-sm transition-all"
            placeholder={t('원하시는 기능이나 모듈을 검색하세요...')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Search Results */}
      <div className="space-y-3">
        {filteredModules.map(mod => {
          const isSubscribed = appUser?.role === 'master' || appUser?.role === 'admin' || (appUser?.activeModules && appUser.activeModules[mod.id]?.status === 'ACTIVE');
          const Icon = mod.icon;
          
          return (
            <button
              key={mod.id}
              onClick={() => handleModuleClick(mod.id)}
              className="w-full flex items-center justify-between p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/60 dark:border-neutral-800 hover:border-blue-500/50 shadow-sm transition-all text-left group"
            >
              <div className="flex items-center gap-3.5">
                <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-neutral-900 dark:text-white font-bold text-sm">{t(mod.titleKey)}</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">{t(mod.descKey)}</p>
                </div>
              </div>
              
              {isSubscribed ? (
                <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:text-blue-500 transition-colors" />
              ) : (
                <Lock className="w-4 h-4 text-amber-500" />
              )}
            </button>
          );
        })}
      </div>

      {/* Paywall Modal */}
      {showPaywall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 w-full max-w-sm text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
              <Lock className="w-7 h-7 text-amber-500" />
            </div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('구독이 필요한 기능입니다')}</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {t('해당 모듈을 사용하시려면 스토어에서 추가 구독을 진행해 주세요. 비즈니스 효율을 극대화할 수 있습니다.')}
            </p>
            <div className="pt-2 flex gap-2">
              <button 
                onClick={() => setShowPaywall(null)}
                className="flex-1 py-3 px-4 rounded-xl font-bold text-xs text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 transition-colors"
              >
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
