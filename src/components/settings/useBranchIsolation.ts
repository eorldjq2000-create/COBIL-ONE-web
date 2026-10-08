import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Checklist } from './branchIsolationSection.logic';

export interface UseBranchIsolationResult {
  enabled: boolean;
  checklist: Checklist | null;
  loading: boolean;
  error: string | null;
  fetchChecklist: () => Promise<void>;
  setEnabled: (
    enabled: boolean,
    confirmHqListVersion?: string
  ) => Promise<{ conflict?: boolean; ok?: boolean; error?: boolean }>;
}

export function useBranchIsolation(): UseBranchIsolationResult {
  const { t } = useLanguage();
  const [enabled, setEnabledState] = useState<boolean>(false);
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchChecklist = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/companies/branch-isolation');
      if (!res.ok) {
        setError(t('점검을 불러오지 못했습니다.'));
        return;
      }
      const data = await res.json();
      setEnabledState(Boolean(data?.enabled));
      setChecklist(data?.checklist ?? null);
    } catch {
      setError(t('점검을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchChecklist();
  }, [fetchChecklist]);

  const setEnabled = useCallback(
    async (nextEnabled: boolean, confirmHqListVersion?: string) => {
      setLoading(true);
      setError(null);
      try {
        const payload: { enabled: boolean; confirmHqListVersion?: string } = {
          enabled: nextEnabled,
        };
        if (confirmHqListVersion !== undefined) {
          payload.confirmHqListVersion = confirmHqListVersion;
        }

        const res = await apiFetch('/api/companies/branch-isolation', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        if (res.status === 200) {
          await fetchChecklist();
          return { ok: true };
        }

        if (res.status === 409) {
          try {
            const data = await res.json();
            if (data?.checklist) {
              setChecklist(data.checklist);
            }
          } catch {
            // ignore JSON parse error
          }
          return { conflict: true };
        }

        setError(t('점검을 불러오지 못했습니다.'));
        return { error: true };
      } catch {
        setError(t('점검을 불러오지 못했습니다.'));
        return { error: true };
      } finally {
        setLoading(false);
      }
    },
    [fetchChecklist, t]
  );

  return {
    enabled,
    checklist,
    loading,
    error,
    fetchChecklist,
    setEnabled,
  };
}
