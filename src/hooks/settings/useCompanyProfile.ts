'use client';

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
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
    try {
      setLoading(true);
      const res = await fetch('/api/companies/profile');
      if (!res.ok) {
        throw new Error('Failed to fetch profile');
      }
      const data = await res.json();
      if (data.profile) {
        setProfile({
          company_name: data.profile.company_name || '',
          biz_no: data.profile.biz_no || '',
          ceo_name: data.profile.ceo_name || '',
          address: data.profile.address || '',
          phone: data.profile.phone || '',
          email: data.profile.email || '',
          logo_data_url: data.profile.logo_data_url || '',
          seal_data_url: data.profile.seal_data_url || '',
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const saveProfile = async (newProfile: DocumentProfile): Promise<boolean> => {
    try {
      setSaving(true);
      const res = await fetch('/api/companies/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newProfile),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || t('회사 문서 정보 저장에 실패했습니다.'));
        return false;
      }
      toast.success(t('회사 문서 정보가 저장되었습니다.'));
      setProfile(data.profile);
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
