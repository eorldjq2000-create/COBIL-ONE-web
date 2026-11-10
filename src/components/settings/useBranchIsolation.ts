import { useState, useEffect, useCallback, useRef } from 'react';
import { v2Fetch, V2Error } from '@/lib/v2/client';
import { useAuth } from '@/contexts/AuthContext';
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
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const [enabled, setEnabledState] = useState<boolean>(false);
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchChecklist = useCallback(async () => {
    if (!companyCode) return;
    setLoading(true);
    setError(null);
    try {
      const data = await v2Fetch<{
        settings: Array<{ setting_key: string; value: any }>;
      }>('/api/v2/operations/settings', {
        companyId: companyCode,
      });
      const setting = data?.settings?.find(
        (s) => s.setting_key === 'branch_isolation'
      );
      if (setting?.value) {
        const val = setting.value as any;
        setEnabledState(Boolean(val.enabled));
        setChecklist(val.checklist ?? null);
      }
    } catch {
      setError(t('점검을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [companyCode]);

  useEffect(() => {
    void fetchChecklist();
  }, [fetchChecklist]);

  const setEnabled = useCallback(
    async (nextEnabled: boolean, confirmHqListVersion?: string) => {
      if (!companyCode) return { error: true };
      setLoading(true);
      setError(null);
      try {
        const payload: { enabled: boolean; confirmHqListVersion?: string } = {
          enabled: nextEnabled,
        };
        if (confirmHqListVersion !== undefined) {
          payload.confirmHqListVersion = confirmHqListVersion;
        }

        await v2Fetch('/api/v2/operations/settings', {
          method: 'POST',
          companyId: companyCode,
          headers: {
            'Idempotency-Key': idempotencyKeyRef.current,
          },
          body: JSON.stringify({
            setting_key: 'branch_isolation',
            value: payload,
          }),
        });

        // 갱신 성공 시 다음 액션을 위해 새 멱등키 생성
        idempotencyKeyRef.current = crypto.randomUUID();
        await fetchChecklist();
        return { ok: true };
      } catch (err: unknown) {
        if (err instanceof V2Error && err.status === 409) {
          return { conflict: true };
        }
        setError(t('점검을 불러오지 못했습니다.'));
        return { error: true };
      } finally {
        setLoading(false);
      }
    },
    [companyCode, fetchChecklist]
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
