'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';

export interface FeatureFlagState {
  isAutoScrapingReady: boolean;
  isDemoMode: boolean;
  isAutoPayReady: boolean;
  modulesReady?: boolean;
  modules: Record<string, boolean>;
  readOnly?: boolean;
  isModuleEnabled: (moduleId: string) => boolean;
}

const defaultModules: Record<string, boolean> = {};

const defaultState: FeatureFlagState = {
  isAutoScrapingReady: false,
  isDemoMode: false,
  isAutoPayReady: false,
  modulesReady: false,
  modules: defaultModules,
  readOnly: false,
  isModuleEnabled: (modId: string) => {
    const upper = modId.toUpperCase();
    if (upper === 'C') return true;
    return defaultModules[upper] !== false;
  },
};

const responseSchema = z.object({
  flags: z.object({
    isAutoScrapingReady: z.boolean().optional(),
    isDemoMode: z.boolean().optional(),
    isAutoPayReady: z.boolean().optional(),
  }).strict(),
  status: z.enum(['configured', 'absent']),
  modules: z.record(z.string(), z.boolean()).optional(),
  readOnly: z.boolean().optional(),
}).passthrough();

export function resolveFeatureFlags(
  globalData: Record<string, unknown> = {},
  companyData: Record<string, unknown> = {},
  hasCompany = false
): Omit<FeatureFlagState, 'modules' | 'isModuleEnabled'> {
  return {
    isAutoScrapingReady: globalData.isAutoScrapingReady === true || (hasCompany && companyData.isAutoScrapingReady === true),
    isDemoMode: hasCompany && companyData.isDemoMode === true,
    isAutoPayReady: globalData.isAutoPayReady === true,
  };
}

const FeatureFlagContext = createContext<FeatureFlagState>(defaultState);

export function FeatureFlagProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, me, isLoading } = useAuth();
  const company = me?.currentCompanyId;
  const identity = currentUser && company ? `${currentUser.id}:${company}` : null;
  const [state, setState] = useState<{
    identity: string | null;
    rawFlags: { isAutoScrapingReady: boolean; isDemoMode: boolean; isAutoPayReady: boolean };
    modulesReady: boolean;
    modules: Record<string, boolean>;
    readOnly: boolean;
  }>({
    identity: null,
    rawFlags: { isAutoScrapingReady: false, isDemoMode: false, isAutoPayReady: false },
    modulesReady: false,
    modules: defaultModules,
    readOnly: false,
  });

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
        const raw = await v2Fetch('/api/v2/me/flags', {
          companyId,
          cache: 'no-store',
          signal: controller.signal,
        });
        const result = responseSchema.parse(raw);
        if (active) {
          setState({
            identity,
            rawFlags: { ...defaultState, ...result.flags },
            modulesReady: result.modules !== undefined,
            modules: result.modules || {},
            readOnly: result.readOnly === true,
          });
        }
      } catch {
        if (active) {
          setState({
            identity,
            rawFlags: defaultState,
            modulesReady: false,
            modules: defaultModules,
            readOnly: false,
          });
        }
      } finally {
        clearTimeout(timeout);
        if (active) {
          timer = setTimeout(() => { void poll(); }, 30000);
        }
      }
    }

    void poll();
    return () => {
      active = false;
      controller?.abort();
      clearTimeout(timer);
    };
  }, [identity, company, isLoading]);

  const value: FeatureFlagState = useMemo(() => {
    const isReady = !isLoading && state.identity === identity && Boolean(identity);
    const flags = isReady ? state.rawFlags : defaultState;
    const modules = isReady ? state.modules : defaultModules;
    return {
      isAutoScrapingReady: flags.isAutoScrapingReady,
      isDemoMode: flags.isDemoMode,
      isAutoPayReady: flags.isAutoPayReady,
      modulesReady: isReady && state.modulesReady,
      modules,
      readOnly: isReady && state.readOnly,
      isModuleEnabled: (modId: string) => {
        const upper = modId.toUpperCase();
        if (upper === 'C') return true;
        return modules[upper] !== false;
      },
    };
  }, [isLoading, state, identity]);

  return (
    <FeatureFlagContext.Provider value={value}>
      {children}
    </FeatureFlagContext.Provider>
  );
}

export const useFeatureFlags = () => useContext(FeatureFlagContext);
