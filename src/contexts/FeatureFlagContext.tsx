'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';

export interface FeatureFlagState {
  isAutoScrapingReady: boolean;
  isDemoMode: boolean;
  isAutoPayReady: boolean;
}

const defaultState: FeatureFlagState = {
  isAutoScrapingReady: false,
  isDemoMode: false,
  isAutoPayReady: false,
};

export function resolveFeatureFlags(
  globalData: Record<string, any> = {},
  companyData: Record<string, any> = {},
  hasCompany: boolean = false
): FeatureFlagState {
  if (hasCompany) {
    return {
      isAutoScrapingReady: !!(globalData.isAutoScrapingReady || companyData.isAutoScrapingReady),
      // 2026-10-07: 전역 데모 플래그가 전 고객 화면에 가짜 데이터를 섞었다 — 데모가 필요하면 그 회사 문서에만 켠다
      isDemoMode: !!companyData.isDemoMode,
      isAutoPayReady: !!globalData.isAutoPayReady,
    };
  }
  return {
    isAutoScrapingReady: !!globalData.isAutoScrapingReady,
    // 2026-10-07: 전역 데모 플래그가 전 고객 화면에 가짜 데이터를 섞었다 — 데모가 필요하면 그 회사 문서에만 켠다
    isDemoMode: false,
    isAutoPayReady: !!globalData.isAutoPayReady,
  };
}

const FeatureFlagContext = createContext<FeatureFlagState>(defaultState);

export function FeatureFlagProvider({ children }: { children: React.ReactNode }) {
  const [flags, setFlags] = useState<FeatureFlagState>(defaultState);
  const { appUser, isLoading } = useAuth();

  useEffect(() => {
    if (!db) return; // safeguard for SSR if needed
    
    // [UX Auth Hydration 방어] 
    // 유저 정보가 아직 로딩 중이라면 구독을 보류하거나 안전한 fallback 상태 유지
    if (isLoading) {
      return;
    }

    const globalFlagRef = doc(db, 'SystemSettings', 'FeatureFlags');
    let unsubscribeCompany = () => {};

    const unsubscribeGlobal = onSnapshot(globalFlagRef, (globalSnap) => {
      const globalData = globalSnap.exists() ? globalSnap.data() : {};
      
      if (appUser?.company_code) {
        const companyFlagRef = doc(db, 'Companies', appUser.company_code, 'Settings', 'FeatureFlags');
        unsubscribeCompany(); // Clean up previous listener
        unsubscribeCompany = onSnapshot(companyFlagRef, (companySnap) => {
          const companyData = companySnap.exists() ? companySnap.data() : {};
          setFlags(resolveFeatureFlags(globalData, companyData, true));
        });
      } else {
        setFlags(resolveFeatureFlags(globalData, {}, false));
      }
    }, (error) => {
      console.error('Feature Flag subscription error:', error);
    });

    return () => {
      unsubscribeGlobal();
      unsubscribeCompany();
    };
  }, [appUser?.company_code, isLoading]);

  return (
    <FeatureFlagContext.Provider value={flags}>
      {children}
    </FeatureFlagContext.Provider>
  );
}

export function useFeatureFlags() {
  return useContext(FeatureFlagContext);
}
