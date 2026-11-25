'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { getRouteLocale } from '@/utils/locale';
import { apiFetch } from '@/lib/apiClient';
import { toast } from 'sonner';
import { isLocalInstallMode } from '@/lib/local/localMode';
import type { StepId, OnboardingComputationResult, ComputedStep } from '@/lib/onboarding/steps';

const FOCUS_REFETCH_STALE_MS = 60_000;

export function isUserEligible(role?: string | null): boolean {
  return role === 'master' || role === 'admin';
}

export function calculateOptimisticStepUpdate(
  prev: OnboardingComputationResult | null,
  stepId: StepId,
  newState: ComputedStep['state'],
  newSource: ComputedStep['source']
): OnboardingComputationResult | null {
  if (!prev) return prev;
  const updatedSteps = prev.steps.map((s) =>
    s.id === stepId ? { ...s, state: newState, source: newSource } : s
  );
  const remaining = updatedSteps.filter((s) => s.state === 'todo' || s.state === 'unknown').length;
  return {
    ...prev,
    steps: updatedSteps,
    remaining,
    visible: remaining > 0,
    reason: remaining === 0 ? 'COMPLETED' : null,
  };
}

export function calculateOptimisticDismiss(
  prev: OnboardingComputationResult | null
): OnboardingComputationResult | null {
  if (!prev) return null;
  return { ...prev, visible: false, dismissed: true, reason: 'DISMISSED' };
}

export function useOnboarding() {
  const { appUser } = useAuth();
  const { lang, t } = useLanguage();
  const [data, setData] = useState<OnboardingComputationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastFetchedRef = useRef<number>(0);

  const isEligible = !isLocalInstallMode() && isUserEligible(appUser?.role);
  const routeLocale = getRouteLocale(lang);

  const fetchOnboarding = useCallback(async () => {
    if (!isEligible) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/companies/onboarding?lang=${routeLocale}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: OnboardingComputationResult = await res.json();
      setData(json);
      lastFetchedRef.current = Date.now();
    } catch (err) {
      console.warn('[useOnboarding] Failed to load onboarding state:', err);
      setError('LOAD_FAILED');
    } finally {
      setLoading(false);
    }
  }, [isEligible, routeLocale]);

  useEffect(() => {
    fetchOnboarding();
  }, [fetchOnboarding]);

  useEffect(() => {
    if (!isEligible) return;
    const handleFocus = () => {
      if (Date.now() - lastFetchedRef.current > FOCUS_REFETCH_STALE_MS) {
        fetchOnboarding();
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [isEligible, fetchOnboarding]);

  const updateStepLocally = (
    stepId: StepId,
    newState: ComputedStep['state'],
    newSource: ComputedStep['source']
  ) => {
    setData((prev) => calculateOptimisticStepUpdate(prev, stepId, newState, newSource));
  };

  const skipStep = async (stepId: StepId) => {
    const prev = data;
    updateStepLocally(stepId, 'skipped', null);
    try {
      const res = await apiFetch('/api/companies/onboarding', {
        method: 'POST',
        body: JSON.stringify({ action: 'SKIP', step: stepId }),
      });
      if (!res.ok) throw new Error('SKIP_FAILED');
    } catch {
      setData(prev);
      toast.error(t('저장하지 못했어요. 다시 시도해 주세요'));
    }
  };

  const unskipStep = async (stepId: StepId) => {
    const prev = data;
    updateStepLocally(stepId, 'todo', null);
    try {
      const res = await apiFetch('/api/companies/onboarding', {
        method: 'POST',
        body: JSON.stringify({ action: 'UNSKIP', step: stepId }),
      });
      if (!res.ok) throw new Error('UNSKIP_FAILED');
    } catch {
      setData(prev);
      toast.error(t('저장하지 못했어요. 다시 시도해 주세요'));
    }
  };

  const doneStep = async (stepId: StepId) => {
    const prev = data;
    updateStepLocally(stepId, 'done', 'manual');
    try {
      const res = await apiFetch('/api/companies/onboarding', {
        method: 'POST',
        body: JSON.stringify({ action: 'DONE', step: stepId }),
      });
      if (!res.ok) throw new Error('DONE_FAILED');
    } catch {
      setData(prev);
      toast.error(t('저장하지 못했어요. 다시 시도해 주세요'));
    }
  };

  const dismiss = async () => {
    const prev = data;
    setData((old) => calculateOptimisticDismiss(old));
    toast.info(t('설정 > 워크스페이스에서 다시 열 수 있어요'));
    try {
      const res = await apiFetch('/api/companies/onboarding', {
        method: 'POST',
        body: JSON.stringify({ action: 'DISMISS' }),
      });
      if (!res.ok) throw new Error('DISMISS_FAILED');
    } catch {
      setData(prev);
      toast.error(t('저장하지 못했어요. 다시 시도해 주세요'));
    }
  };

  const reopen = async () => {
    try {
      const res = await apiFetch('/api/companies/onboarding', {
        method: 'POST',
        body: JSON.stringify({ action: 'REOPEN' }),
      });
      if (!res.ok) throw new Error('REOPEN_FAILED');
      await fetchOnboarding();
    } catch {
      toast.error(t('저장하지 못했어요. 다시 시도해 주세요'));
    }
  };

  return {
    loading,
    data,
    error,
    isEligible,
    refetch: fetchOnboarding,
    skipStep,
    unskipStep,
    doneStep,
    dismiss,
    reopen,
  };
}
