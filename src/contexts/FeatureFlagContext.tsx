'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';

export interface FeatureFlagState {
  isAutoScrapingReady: boolean;
  isDemoMode: boolean;
  isAutoPayReady: boolean;
}
const defaultState: FeatureFlagState = { isAutoScrapingReady: false, isDemoMode: false, isAutoPayReady: false };
const responseSchema = z.object({
  flags: z.object({ isAutoScrapingReady: z.boolean().optional(), isDemoMode: z.boolean().optional(), isAutoPayReady: z.boolean().optional() }).strict(),
  status: z.enum(['configured', 'absent']),
}).strict();

export function resolveFeatureFlags(globalData: Record<string, unknown> = {}, companyData: Record<string, unknown> = {}, hasCompany = false): FeatureFlagState {
  return {
    isAutoScrapingReady: globalData.isAutoScrapingReady === true || hasCompany && companyData.isAutoScrapingReady === true,
    isDemoMode: hasCompany && companyData.isDemoMode === true,
    isAutoPayReady: globalData.isAutoPayReady === true,
  };
}
const FeatureFlagContext = createContext<FeatureFlagState>(defaultState);

export function FeatureFlagProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, me, isLoading } = useAuth();
  const company = me?.currentCompanyId;
  const identity = currentUser && company ? `${currentUser.id}:${company}` : null;
  const [state, setState] = useState<{ identity: string | null; flags: FeatureFlagState }>({ identity: null, flags: defaultState });
  useEffect(() => {
    if (!identity || !company || isLoading) return;
    const companyId = company;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController;
    async function poll() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const result = responseSchema.parse(await v2Fetch('/api/v2/me/flags', {
          companyId, cache: 'no-store', signal: controller.signal,
        }));
        if (active) setState({ identity, flags: { ...defaultState, ...result.flags } });
      } catch {
        if (active) setState({ identity, flags: defaultState });
      } finally {
        clearTimeout(timeout);
        if (active) timer = setTimeout(() => { void poll(); }, 30000);
      }
    }
    void poll();
    return () => { active = false; controller?.abort(); clearTimeout(timer); };
  }, [identity, company, isLoading]);
  return <FeatureFlagContext.Provider value={!isLoading && state.identity === identity && identity ? state.flags : defaultState}>
    {children}
  </FeatureFlagContext.Provider>;
}

export const useFeatureFlags = () => useContext(FeatureFlagContext);
