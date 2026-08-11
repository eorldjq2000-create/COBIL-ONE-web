"use client";

import React, { useState, useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { Search, Lock, ShieldAlert, ChevronRight, Box, CreditCard, Calculator, FolderTree, Users, FileCheck, HelpCircle } from 'lucide-react';
import { useRouter, useParams } from 'next/navigation';
import Fuse from 'fuse.js';
import { searchableShortcuts, SearchItem } from '@/data/searchableShortcuts';
import { hasPermission } from '@/utils/permissions';

export default function MobileSearch() {
  const { t } = useLanguage();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { appUser } = useAuth();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [lockReason, setLockReason] = useState<{ item: SearchItem; reason: 'no_subscription' | 'no_permission' } | null>(null);

  // Fuse.js search engine setup
  const fuse = useMemo(() => {
    return new Fuse(searchableShortcuts, {
      keys: ["name", "desc", "keywords"],
      threshold: 0.4,
    });
  }, []);

  const searchResults = useMemo(() => {
    if (!query.trim()) {
      return searchableShortcuts;
    }
    return fuse.search(query).map((r) => r.item);
  }, [query, fuse]);

  const checkAccess = (item: SearchItem) => {
    const isSubscribed =
      appUser?.role === 'master' ||
      appUser?.role === 'admin' ||
      item.moduleId === 'core' ||
      item.moduleId === 'warehouse' ||
      (appUser?.activeModules && appUser.activeModules[item.moduleId]?.status === 'ACTIVE');

    const isPermitted =
      appUser?.role === 'master' ||
      appUser?.role === 'admin' ||
      !item.permissionKey ||
      hasPermission(appUser as any, item.permissionKey as any);

    return { isSubscribed, isPermitted, hasAccess: isSubscribed && isPermitted };
  };

  const handleItemClick = (item: SearchItem) => {
    const { isSubscribed, isPermitted, hasAccess } = checkAccess(item);

    if (hasAccess) {
      router.push(`/${lang}${item.path}`);
    } else if (!isSubscribed) {
      setLockReason({ item, reason: 'no_subscription' });
    } else {
      setLockReason({ item, reason: 'no_permission' });
    }
  };

  const getModuleBadgeColor = (moduleId: string) => {
    switch (moduleId) {
      case 'finance':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
      case 'sales':
        return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
      case 'production':
        return 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20';
      case 'hr':
        return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
      case 'approval':
        return 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20';
      default:
        return 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 border-neutral-500/20';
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
            placeholder={t('원하시는 기능이나 메뉴를 검색하세요 (예: 발주, 수금, 전표)...')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
            >
              지우기
            </button>
          )}
        </div>
      </div>

      {/* Search Results */}
      {searchResults.length > 0 ? (
        <div className="space-y-3">
          {searchResults.map((item, idx) => {
            const { isSubscribed, isPermitted, hasAccess } = checkAccess(item);

            return (
              <button
                key={`${item.path}-${idx}`}
                onClick={() => handleItemClick(item)}
                className="w-full flex items-center justify-between p-4 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/60 dark:border-neutral-800 hover:border-blue-500/50 shadow-sm transition-all text-left group"
              >
                <div className="flex items-center gap-3.5 min-w-0 pr-2">
                  <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
                    <Search className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getModuleBadgeColor(item.moduleId)} uppercase tracking-wider shrink-0`}>
                        {item.moduleId}
                      </span>
                      <h3 className="text-neutral-900 dark:text-white font-bold text-sm truncate">{item.name}</h3>
                    </div>
                    <p className="text-xs text-neutral-400 truncate">{item.desc}</p>
                  </div>
                </div>

                <div className="shrink-0 pl-2">
                  {hasAccess ? (
                    <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:text-blue-500 transition-colors" />
                  ) : !isSubscribed ? (
                    <Lock className="w-4 h-4 text-amber-500" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-rose-500" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        /* Empty State */
        <div className="text-center py-14 px-4 space-y-3 bg-white dark:bg-neutral-900/50 border border-neutral-200/60 dark:border-neutral-800 rounded-3xl">
          <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-400 flex items-center justify-center mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-neutral-700 dark:text-neutral-200">
            "{query}" 검색 결과가 없습니다
          </p>
          <p className="text-xs text-neutral-400 leading-relaxed max-w-xs mx-auto">
            단어의 철자를 확인하거나 '발주', '전표', '근태', '재고' 등 다른 키워드로 검색해 보세요.
          </p>
        </div>
      )}

      {/* Lock Reason Modal */}
      {lockReason && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 w-full max-w-sm text-center space-y-4 shadow-2xl">
            {lockReason.reason === 'no_subscription' ? (
              <>
                <div className="w-14 h-14 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
                  <Lock className="w-7 h-7 text-amber-500" />
                </div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('구독이 필요한 기능입니다')}</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  [{lockReason.item.name}] 모듈을 사용하시려면 기업 스토어에서 추가 모듈 구독을 진행해 주세요.
                </p>
              </>
            ) : (
              <>
                <div className="w-14 h-14 bg-rose-500/10 rounded-full flex items-center justify-center mx-auto mb-2">
                  <ShieldAlert className="w-7 h-7 text-rose-500" />
                </div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('접근 권한이 없는 메뉴입니다')}</h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  회사는 [{lockReason.item.name}] 모듈을 구독 중이나, 현재 사용자 계정의 직급/직무 권한에 해당 기능 접근 권한이 부여되지 않았습니다. 관리자에게 권한 부여를 문의해 주세요.
                </p>
              </>
            )}

            <div className="pt-2 flex gap-2">
              <button
                onClick={() => setLockReason(null)}
                className="w-full py-3 px-4 rounded-xl font-bold text-xs text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
              >
                {t('확인 / 닫기')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
