import { useState, useEffect } from 'react';
import { collection, query, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';

export interface RoutingStep {
  id?: string;
  stepNumber: number;
  stationName: string;
  item: string;
  totalQty: number;
  completedQty: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}

export function useProductionRouting() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [steps, setSteps] = useState<RoutingStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }

    const company_code = appUser.company_code;
    const q = query(
      collection(db, 'Companies', company_code, 'Production_Routings')
    );

    // 1. Firestore 실시간 구독 및 useEffect 이탈 시 unsubscribe 메모리 해제 보장 (Cleanup)
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: RoutingStep[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RoutingStep, 'id'>),
        }));
        list.sort((a, b) => a.stepNumber - b.stepNumber);
        setSteps(list);
        setLoading(false);
      },
      (error) => {
        console.error('[useProductionRouting] Subscription error:', error);
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [appUser?.company_code]);

  // 2. 수량 이동 트랜잭션 (초과 수량 검증 포함)
  const advanceStep = async (stepId: string, moveQty: number) => {
    if (!appUser?.company_code) return;
    if (moveQty <= 0) {
      toast.error(t('유효한 이동 수량을 입력하세요.'));
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await apiFetch('/api/production/routing', {
        method: 'POST',
        body: JSON.stringify({ stepId, moveQty })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('수량 이동 처리 중 오류가 발생했습니다.'));
      }

      toast.success(t('성공적으로 공정 수량이 이동되었습니다.'));
    } catch (err: any) {
      console.error('[advanceStep Error]:', err);
      toast.error(err.message || t('수량 이동 처리 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    steps,
    loading,
    isSubmitting,
    advanceStep,
  };
}
