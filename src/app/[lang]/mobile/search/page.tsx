"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Search, Lock, Box, LayoutDashboard, Briefcase } from 'lucide-react';
// import { useAuth } from '@/contexts/AuthContext'; 

// Dummy subscription data
const MOCK_SUBSCRIBED_MODULES = ['finance', 'sales', 'warehouse', 'production', 'approval'];

const ALL_SEARCHABLE_MODULES = [
  { id: 'finance', icon: Briefcase, titleKey: '스마트 회계 & 자금', descKey: '전표 및 장부 관리' },
  { id: 'sales', icon: LayoutDashboard, titleKey: '영업 및 수주', descKey: '수주/발주 및 거래처 관리' },
  { id: 'warehouse', icon: Box, titleKey: '창고 및 재고', descKey: '자재 입출고 현황' },
  { id: 'scm', icon: Box, titleKey: '스마트 SCM & 물류', descKey: '배송 및 물류 추적' },
  { id: 'hr', icon: Box, titleKey: '인사 & 급여대장', descKey: '근태 및 급여 관리' },
];

export default function MobileSearch() {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [showPaywall, setShowPaywall] = useState<string | null>(null);

  const filteredModules = ALL_SEARCHABLE_MODULES.filter(m => 
    t(m.titleKey).toLowerCase().includes(query.toLowerCase()) || 
    t(m.descKey).toLowerCase().includes(query.toLowerCase())
  );

  const handleModuleClick = (moduleId: string) => {
    if (!MOCK_SUBSCRIBED_MODULES.includes(moduleId)) {
      setShowPaywall(moduleId);
    } else {
      // In a real app, navigate to the module
      alert(t('해당 모듈로 이동합니다.'));
    }
  };

  return (
    <div className="min-h-full pb-8 p-5 space-y-6">
      <div className="pt-2">
        <h1 className="text-2xl font-bold font-jakarta tracking-tight text-white mb-4">{t('통합 검색')}</h1>
        
        {/* Search Input */}
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-5 w-5 text-gray-400" />
          </div>
          <input
            type="text"
            className="block w-full pl-10 pr-3 py-3 border-none rounded-2xl leading-5 bg-white/10 text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 sm:text-sm backdrop-blur-md transition-all"
            placeholder={t('원하시는 기능이나 모듈을 검색하세요')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Search Results */}
      <div className="space-y-3">
        {filteredModules.map(mod => {
          const isSubscribed = MOCK_SUBSCRIBED_MODULES.includes(mod.id);
          const Icon = mod.icon;
          
          return (
            <button
              key={mod.id}
              onClick={() => handleModuleClick(mod.id)}
              className="w-full flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5 hover:bg-white/10 transition-colors text-left"
            >
              <div className="flex items-center gap-4">
                <div className="p-3 bg-white/10 rounded-xl">
                  <Icon className="w-5 h-5 text-gray-300" />
                </div>
                <div>
                  <h3 className="text-white font-medium">{t(mod.titleKey)}</h3>
                  <p className="text-xs text-gray-400 mt-1">{t(mod.descKey)}</p>
                </div>
              </div>
              
              {!isSubscribed && (
                <Lock className="w-4 h-4 text-gray-500" />
              )}
            </button>
          );
        })}
      </div>

      {/* Paywall Modal */}
      {showPaywall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-[#121214] border border-white/10 rounded-3xl p-6 w-full max-w-sm text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
              <Lock className="w-8 h-8 text-blue-400" />
            </div>
            <h2 className="text-xl font-bold text-white">{t('구독이 필요한 기능입니다')}</h2>
            <p className="text-sm text-gray-400">
              {t('해당 모듈을 사용하시려면 스토어에서 추가 구독을 진행해 주세요. 비즈니스 효율을 극대화할 수 있습니다.')}
            </p>
            <div className="pt-4 flex gap-3">
              <button 
                onClick={() => setShowPaywall(null)}
                className="flex-1 py-3 px-4 rounded-xl font-medium text-gray-300 bg-white/5 hover:bg-white/10 transition-colors"
              >
                {t('닫기')}
              </button>
              <button 
                className="flex-1 py-3 px-4 rounded-xl font-medium text-white bg-blue-600 hover:bg-blue-500 transition-colors shadow-lg shadow-blue-500/20"
              >
                {t('알아보기')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
