"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { v2Fetch, v2Mutate } from "@/lib/v2/client";
import { DEFAULT_APPROVAL_POLICY, type ApprovalPolicyConfig } from "@/types/approvalPolicy";
import { toast } from "sonner";

interface SettingsResponse {
  settings?: Array<{
    setting_key: string;
    value: unknown;
  }>;
}

export function useApprovalPolicy() {
  const auth = useAuth() as unknown as {
    appUser?: { company_code?: string; [key: string]: unknown };
    activeCompanyId?: string;
    me?: { company_id?: string };
  };
  const companyId = auth?.activeCompanyId || auth?.me?.company_id || auth?.appUser?.company_code;

  const [policy, setPolicy] = useState<ApprovalPolicyConfig>(DEFAULT_APPROVAL_POLICY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const fetchPolicy = useCallback(async () => {
    if (!companyId) {
      setPolicy(DEFAULT_APPROVAL_POLICY);
      setLoading(false);
      return;
    }

    try {
      const res = await v2Fetch<SettingsResponse>('/api/v2/operations/settings', {
        companyId,
      });
      const entry = res?.settings?.find((s) => s.setting_key === 'approval_policy');
      if (entry && entry.value && typeof entry.value === 'object') {
        setPolicy({
          ...DEFAULT_APPROVAL_POLICY,
          ...(entry.value as Partial<ApprovalPolicyConfig>),
        });
      } else {
        setPolicy(DEFAULT_APPROVAL_POLICY);
      }
    } catch {
      // v2 설정 엔드포인트 미지원 또는 오류 시 기본 정책으로 안전하게 폴백
      setPolicy(DEFAULT_APPROVAL_POLICY);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void fetchPolicy();
  }, [fetchPolicy]);

  const updatePolicy = useCallback(
    async (newPolicy: Partial<ApprovalPolicyConfig>): Promise<boolean> => {
      if (!companyId) {
        toast.error('소속 회사 정보를 찾을 수 없습니다.');
        return false;
      }

      setSaving(true);
      try {
        const merged = { ...policy, ...newPolicy };
        // updated_at, updated_by 는 서버가 관리하거나 허용하지 않으므로 전송 제외
        const { updated_at: _at, updated_by: _by, ...cleanValue } = merged as any;

        const path = '/api/v2/operations/settings';
        const bodyStr = JSON.stringify({
          setting_key: 'approval_policy',
          value: cleanValue,
        });
        const sig = JSON.stringify(['POST', path, bodyStr]);
        if (!idemRef.current || idemRef.current.sig !== sig) {
          idemRef.current = { sig, key: crypto.randomUUID() };
        }

        await v2Mutate(path, {
          method: 'POST',
          companyId,
          headers: { 'Idempotency-Key': idemRef.current.key },
          body: bodyStr,
        });
        idemRef.current = null;

        await fetchPolicy();
        toast.success('결재 승인 정책이 성공적으로 저장되었습니다.');
        return true;
      } catch (err: any) {
        console.error(err);
        toast.error(err?.message || '결재 정책 저장에 실패했습니다.');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [companyId, policy, fetchPolicy]
  );

  return {
    policy,
    loading,
    saving,
    updatePolicy,
  };
}
