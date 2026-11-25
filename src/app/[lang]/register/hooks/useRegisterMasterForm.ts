"use client";

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { z } from 'zod';
import { PolicyType } from '@/components/PolicyModal';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { signUp } from '@/lib/v2/auth';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { v2Fetch, V2Error } from '@/lib/v2/client';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { getRouteLocale } from '@/utils/locale';
import { requestLocalLicenseLogin } from '@/lib/v2/localAuthClient';
import { DPA_VERSION, PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal/policyVersions';

export const signupSchema = z.object({
  email: z.email().max(254), password: z.string().min(8).max(128).regex(/[^\p{L}\p{N}\s]/u),
  display_name: z.string().trim().min(1).max(100),
  company_name: z.string().trim().min(1).max(200),
  agree_terms: z.literal(true), agree_privacy: z.literal(true), agree_dpa: z.literal(true), agree_marketing: z.boolean(),
}).strict();

export function useRegisterMasterForm() {
  const { t, lang } = useLanguage();
  const { reloadProfile } = useAuth();
  const router = useRouter();
  const routeLang = getRouteLocale(lang);
  const localMode = isLocalInstallMode();
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [emailId, setEmailId] = useState('');
  const [emailDomain, setEmailDomain] = useState('@gmail.com');
  const [customDomain, setCustomDomain] = useState('');
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [licenseCode, setLicenseCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const onboardingWork = useRef<{ signature: string; key: string } | null>(null);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreeDpa, setAgreeDpa] = useState(false);
  const [agreeMarketing, setAgreeMarketing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<PolicyType>('terms');

  async function handleRegister(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    const parsed = signupSchema.safeParse({
      email: `${emailId.trim()}${emailDomain === 'direct' ? `@${customDomain.trim()}` : emailDomain}`,
      password, display_name: name, company_name: companyName,
      agree_terms: agreeTerms, agree_privacy: agreePrivacy, agree_dpa: agreeDpa, agree_marketing: agreeMarketing,
    });
    if (!parsed.success) { setError(t('auth.signupInvalid')); return; }
    const trimmedLicense = licenseCode.trim();
    if (localMode && trimmedLicense.length < 4) {
      setError(t('구매하신 16자리 라이선스 코드를 입력해 주세요.'));
      return;
    }

    inFlight.current = true; setLoading(true); setError(null);
    try {
      if (localMode) {
        const current = await getSupabaseClient().auth.getSession();
        const sameActiveUser = current.data.session?.user?.email?.toLowerCase() === parsed.data.email.toLowerCase();
        if (!sameActiveUser) {
          try {
            await signUp(parsed.data.email, parsed.data.password, routeLang);
          } catch (signupErr) {
            const code = signupErr && typeof signupErr === 'object' && 'code' in signupErr ? String(signupErr.code) : '';
            if (code === 'user_already_exists') {
              setError(t('이미 등록된 이메일입니다. 로그인 화면에서 로그인해 주세요.'));
              return;
            }
            throw signupErr;
          }
        }
        const sig = JSON.stringify({ email: parsed.data.email, company: parsed.data.company_name, name: parsed.data.display_name, license: trimmedLicense });
        if (onboardingWork.current?.signature !== sig) onboardingWork.current = { signature: sig, key: crypto.randomUUID() };
        await v2Fetch('/api/v2/onboarding/company', {
          method: 'POST',
          headers: { 'Idempotency-Key': onboardingWork.current.key },
          body: JSON.stringify({
            company_name: parsed.data.company_name,
            display_name: parsed.data.display_name,
            agree_terms: true,
            agree_privacy: true,
            agree_dpa: true,
            agree_marketing: parsed.data.agree_marketing,
            license_code: trimmedLicense,
          }),
        });
        await requestLocalLicenseLogin([{ type: 'TERMS', version: TERMS_VERSION }, { type: 'PRIVACY', version: PRIVACY_VERSION }, { type: 'DPA', version: DPA_VERSION }]);
        try { sessionStorage.removeItem('w4:onboarding'); } catch {}
        await reloadProfile();
        setPassword('');
        toast.success(t('회원가입 및 회사 등록이 완료되었습니다.'));
        router.replace(`/${routeLang}/dashboard`);
        return;
      }

      // 확인 뒤 이름·동의를 재사용할 수 있게 탭에만 보관한다. 비밀번호는 보관하지 않는다.
      const { password: _password, ...draft } = parsed.data;
      sessionStorage.setItem('w4:onboarding', JSON.stringify({ kind: 'company', ...draft }));
      await signUp(parsed.data.email, parsed.data.password, routeLang);
      setPassword('');
      toast.success(t('auth.checkEmail'));
      router.push(`/${routeLang}/verify-email`);
    } catch (err) {
      if (localMode && (err instanceof V2Error || (err instanceof Error && /[가-힣]/.test(err.message)))) {
        setError(err.message);
      } else {
        setError(t('auth.signupError'));
      }
    } finally { inFlight.current = false; setLoading(false); }
  }
  function handleOpenPolicyModal(type: PolicyType) { setModalType(type); setIsModalOpen(true); }
  return {
    name, setName, companyName, setCompanyName, emailId, setEmailId, emailDomain, setEmailDomain,
    customDomain, setCustomDomain, isDomainDropdownOpen, setIsDomainDropdownOpen, password, setPassword,
    licenseCode, setLicenseCode, localMode, routeLang,
    loading, error, agreeTerms, setAgreeTerms, agreePrivacy, setAgreePrivacy, agreeDpa, setAgreeDpa, agreeMarketing, setAgreeMarketing,
    isModalOpen, setIsModalOpen, modalType, handleRegister, handleOpenPolicyModal,
  };
}
