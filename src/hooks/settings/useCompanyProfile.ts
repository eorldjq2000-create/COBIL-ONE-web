'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Fetch } from '@/lib/v2/client';
import { DocumentProfile } from '@/lib/company/companyProfile';

export function isProfileManager(role?: string, rank?: string): boolean {
  const r = (role || '').toLowerCase();
  const rk = (rank || '').trim();
  return (
    r === 'master' ||
    r === 'admin' ||
    r === 'ceo' ||
    rk === '대표' ||
    rk === '대표이사'
  );
}

export function useCompanyProfile(appUser?: { role?: string; rank?: string }) {
  const { t } = useLanguage();
  const { appUser: authUser } = useAuth();
  const companyCode = authUser?.company_code;
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const [profile, setProfile] = useState<DocumentProfile>({
    company_name: '',
    biz_no: '',
    ceo_name: '',
    address: '',
    phone: '',
    email: '',
    logo_data_url: '',
    seal_data_url: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const canEdit = isProfileManager(appUser?.role, appUser?.rank);

  const fetchProfile = useCallback(async () => {
    if (!companyCode) return;
    try {
      setLoading(true);
      const data = await v2Fetch<{
        settings: Array<{ setting_key: string; value: any }>;
      }>('/api/v2/operations/settings', {
        companyId: companyCode,
      });
      const setting = data?.settings?.find(
        (s) => s.setting_key === 'company_profile'
      );
      if (setting?.value) {
        const p = setting.value as Partial<DocumentProfile>;
        setProfile({
          company_name: p.company_name || '',
          biz_no: p.biz_no || '',
          ceo_name: p.ceo_name || '',
          address: p.address || '',
          phone: p.phone || '',
          email: p.email || '',
          logo_data_url: p.logo_data_url || '',
          seal_data_url: p.seal_data_url || '',
        });
      }
    } catch (err) {
      console.error('[useCompanyProfile] Failed to fetch profile:', err);
    } finally {
      setLoading(false);
    }
  }, [companyCode]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const saveProfile = async (newProfile: DocumentProfile): Promise<boolean> => {
    if (!companyCode) return false;
    try {
      setSaving(true);
      await v2Fetch('/api/v2/operations/settings', {
        method: 'POST',
        companyId: companyCode,
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          setting_key: 'company_profile',
          value: newProfile,
        }),
      });
      idempotencyKeyRef.current = crypto.randomUUID();
      toast.success(t('회사 문서 정보가 저장되었습니다.'));
      setProfile(newProfile);
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('오류가 발생했습니다.');
      toast.error(msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  return {
    profile,
    setProfile,
    loading,
    saving,
    canEdit,
    saveProfile,
    refetch: fetchProfile,
  };
}
