'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';

interface FeatureFlagState {
  isAutoScrapingReady: boolean;
  isDemoMode: boolean;
}

const defaultState: FeatureFlagState = {
  isAutoScrapingReady: false,
  isDemoMode: false,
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

    let flagDocRef = doc(db, 'SystemSettings', 'FeatureFlags'); // Fallback

    if (appUser?.company_code) {
      flagDocRef = doc(db, 'Companies', appUser.company_code, 'Settings', 'FeatureFlags');
    }
    
    const unsubscribe = onSnapshot(flagDocRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setFlags({
          isAutoScrapingReady: !!data.isAutoScrapingReady,
          isDemoMode: !!data.isDemoMode,
        });
      } else {
        setFlags(defaultState);
      }
    }, (error) => {
      console.error('Feature Flag subscription error:', error);
    });

    return () => unsubscribe();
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
