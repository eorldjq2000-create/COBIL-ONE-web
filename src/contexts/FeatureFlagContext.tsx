'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';

interface FeatureFlagState {
  isAutoScrapingReady: boolean;
}

const defaultState: FeatureFlagState = {
  isAutoScrapingReady: false,
};

const FeatureFlagContext = createContext<FeatureFlagState>(defaultState);

export function FeatureFlagProvider({ children }: { children: React.ReactNode }) {
  const [flags, setFlags] = useState<FeatureFlagState>(defaultState);

  useEffect(() => {
    if (!db) return; // safeguard for SSR if needed
    
    const flagDocRef = doc(db, 'SystemSettings', 'FeatureFlags');
    
    const unsubscribe = onSnapshot(flagDocRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setFlags({
          isAutoScrapingReady: !!data.isAutoScrapingReady,
        });
      } else {
        setFlags(defaultState);
      }
    }, (error) => {
      console.error('Feature Flag subscription error:', error);
    });

    return () => unsubscribe();
  }, []);

  return (
    <FeatureFlagContext.Provider value={flags}>
      {children}
    </FeatureFlagContext.Provider>
  );
}

export function useFeatureFlags() {
  return useContext(FeatureFlagContext);
}
