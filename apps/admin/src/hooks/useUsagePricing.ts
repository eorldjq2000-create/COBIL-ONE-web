'use client';

import { useState, useEffect, useCallback } from 'react';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { toast } from 'sonner';
import {
  UsageFeatureKey,
  USAGE_FEATURE_KEYS,
  clampUsagePricing,
} from '@/lib/usage/usagePricingLimits';
import {
  detectDirtyFeatures,
  validateFeatureForm,
  buildUpdatePayload,
} from '@/components/usage-pricing/usagePricingForm.logic';

export function useUsagePricing() {
  const [pricing, setPricing] = useState<Record<UsageFeatureKey, any>>(() =>
    clampUsagePricing(null)
  );
  const [originalPricing, setOriginalPricing] = useState<Record<UsageFeatureKey, any>>(() =>
    clampUsagePricing(null)
  );
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 최고관리자 권한 구독
  useEffect(() => {
    const user = auth.currentUser;
    if (!user) {
      setIsSuperAdmin(false);
      return;
    }
    const unsub = onSnapshot(doc(db, 'Admins', user.uid), (snap) => {
      setIsSuperAdmin(
        (snap.exists() && snap.data()?.superAdmin === true) ||
          user.email === 'eorldjq2000@gmail.com'
      );
    });
    return () => unsub();
  }, []);

  const fetchPricing = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const res = await fetch('/api/admin/usage-pricing', {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '사용량 요금 정책을 불러오지 못했습니다.');
      }

      const clamped = clampUsagePricing(data.pricing);
      setPricing(clamped);
      setOriginalPricing(clamped);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '요금 조회 중 오류가 발생했습니다.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPricing();
  }, [fetchPricing]);

  const updateField = (feature: UsageFeatureKey, field: string, value: any) => {
    setPricing((prev) => ({
      ...prev,
      [feature]: {
        ...prev[feature],
        [field]: value,
      },
    }));
  };

  const savePricing = async (targetFeatures?: UsageFeatureKey[]): Promise<boolean> => {
    const dirty = targetFeatures ?? detectDirtyFeatures(originalPricing, pricing);
    if (dirty.length === 0) {
      toast.info('변경된 설정이 없습니다.');
      return true;
    }

    for (const feat of dirty) {
      const v = validateFeatureForm(feat, pricing[feat]);
      if (!v.valid) {
        const firstErr = Object.values(v.errors)[0];
        toast.error(`[${feat}] ${firstErr}`);
        return false;
      }
    }

    setSaving(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('인증 토큰이 없습니다.');

      const payload = buildUpdatePayload(dirty, pricing);

      const res = await fetch('/api/admin/usage-pricing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '저장에 실패했습니다.');
      }

      toast.success('사용량 요금 정책이 성공적으로 저장되었습니다.');
      const nextOrig = { ...originalPricing };
      for (const feat of dirty) {
        nextOrig[feat] = { ...pricing[feat] };
      }
      setOriginalPricing(nextOrig);
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.';
      toast.error(msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  return {
    pricing,
    originalPricing,
    isSuperAdmin,
    loading,
    saving,
    error,
    updateField,
    savePricing,
    fetchPricing,
  };
}
