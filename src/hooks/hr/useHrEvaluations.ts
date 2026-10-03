'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { useLanguage } from '@/contexts/LanguageContext';

export type EvaluatorType = 'PEER' | 'MANAGER' | 'SELF';

export interface EvaluationItem {
  workerUid: string;
  workerName: string;
  rank: string;
  achievementScore: number | null;
  competencyScore: number | null;
  evaluatorType: EvaluatorType | null;
  evaluatorName: string | null;
  updated_at: string | null;
}

export interface SaveEvaluationInput {
  achievementScore: number;
  competencyScore: number;
  evaluatorType?: EvaluatorType;
}

export function useHrEvaluations() {
  const { t } = useLanguage();
  const [items, setItems] = useState<EvaluationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEvaluations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/hr/evaluations');
      if (res.status === 403) {
        setError(t('인사평가를 볼 권한이 없습니다.'));
        setItems([]);
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || '목록을 불러오는 중 오류가 발생했습니다.');
      }
      const data = (await res.json()) as { items?: EvaluationItem[] };
      setItems(data.items || []);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '목록을 불러오는 중 오류가 발생했습니다.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchEvaluations();
  }, [fetchEvaluations]);

  const saveEvaluation = useCallback(
    async (workerUid: string, payload: SaveEvaluationInput) => {
      const res = await apiFetch('/api/hr/evaluations', {
        method: 'POST',
        body: JSON.stringify({
          workerUid,
          achievementScore: payload.achievementScore,
          competencyScore: payload.competencyScore,
          evaluatorType: payload.evaluatorType || 'MANAGER',
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || '평가 저장에 실패했습니다.');
      }

      await fetchEvaluations();
    },
    [fetchEvaluations]
  );

  return {
    items,
    loading,
    error,
    refetch: fetchEvaluations,
    saveEvaluation,
  };
}
