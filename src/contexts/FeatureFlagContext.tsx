'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';

interface FeatureFlagState {
  isAutoScrapingReady: boolean;
  isDemoMode: boolean;
  isAutoPayReady: boolean;
}

const defaultState: FeatureFlagState = {
  isAutoScrapingReady: false,
  isDemoMode: false,
  isAutoPayReady: false,
};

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
          setFlags({
            isAutoScrapingReady: !!(globalData.isAutoScrapingReady || companyData.isAutoScrapingReady),
            isDemoMode: !!(globalData.isDemoMode || companyData.isDemoMode),
            isAutoPayReady: !!globalData.isAutoPayReady,
          });
        });
      } else {
        setFlags({
          isAutoScrapingReady: !!globalData.isAutoScrapingReady,
          isDemoMode: !!globalData.isDemoMode,
          isAutoPayReady: !!globalData.isAutoPayReady,
        });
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
