'use client';

import { useState, useEffect, useCallback } from 'react';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { toast } from 'sonner';
import {
  ParcelProviderFormState,
  parseServerConfigToForm,
  buildSavePayload,
  canSave,
  getFormWarnings,
} from '@/components/system/parcelProviderForm.logic';

const SERVER_CODE_TO_KOREAN: Record<string, string> = {
  INVALID_TRACKING_PROVIDER: '유효하지 않은 배송추적 업체입니다.',
  INVALID_PARCEL_MODE: '유효하지 않은 택배 환경 설정입니다.',
  INVALID_PARCEL_KEY: '택배 API 키 형식이 올바르지 않습니다 (최대 512자).',
  PARCEL_KEY_REQUIRED: '스윗트래커를 사용하려면 API 키를 먼저 입력해야 합니다.',
  AUTH_FORBIDDEN: '최고관리자 권한이 필요합니다.',
  RATE_LIMIT_EXCEEDED: '요청 횟수 제한을 초과했습니다. 잠시 후 다시 시도해주세요.',
  INVALID_DOC_ID: '잘못된 설정 문서 요청입니다.',
  INVALID_JSON: '요청 본문 형식이 올바르지 않습니다.',
  INVALID_BODY: '요청 본문이 올바르지 않습니다.',
};

function mapServerCodeToKorean(rawCode?: string): string {
  if (!rawCode) return '설정 저장 중 오류가 발생했습니다.';
  for (const [code, msg] of Object.entries(SERVER_CODE_TO_KOREAN)) {
    if (rawCode.includes(code)) return msg;
  }
  return '설정 저장 중 오류가 발생했습니다.';
}

export function useParcelProvider() {
  const [form, setForm] = useState<ParcelProviderFormState>(() =>
    parseServerConfigToForm(null)
  );
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/admin/system-config?docId=global_apis', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = mapServerCodeToKorean(data.error);
        throw new Error(msg);
      }
      setForm(parseServerConfigToForm(data));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '설정 조회 중 오류가 발생했습니다.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const updateField = useCallback(
    <K extends keyof ParcelProviderFormState>(field: K, value: ParcelProviderFormState[K]) => {
      setForm((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const save = useCallback(async () => {
    if (!canSave(form, isSuperAdmin)) {
      toast.error('설정을 저장할 수 없는 상태입니다.');
      return false;
    }
    setSaving(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('인증 토큰이 없습니다. 다시 로그인해주세요.');
      }
      const payload = buildSavePayload(form);
      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = mapServerCodeToKorean(data.error);
        throw new Error(msg);
      }
      toast.success('택배 연동 설정이 저장되었습니다.');
      await fetchConfig();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '설정 저장 중 오류가 발생했습니다.';
      setError(msg);
      toast.error(msg);
      return false;
    } finally {
      setSaving(false);
    }
  }, [form, isSuperAdmin, fetchConfig]);

  const warnings = getFormWarnings(form);
  const canSubmit = canSave(form, isSuperAdmin);

  return {
    form,
    isSuperAdmin,
    loading,
    saving,
    error,
    warnings,
    canSubmit,
    updateField,
    save,
    fetchConfig,
  };
}
