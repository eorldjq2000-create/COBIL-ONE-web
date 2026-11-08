"use client";

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { z } from 'zod';
import { PolicyType } from '@/components/PolicyModal';
import { useLanguage } from '@/contexts/LanguageContext';
import { signUp } from '@/lib/v2/auth';

export const signupSchema = z.object({
  email: z.email().max(254), password: z.string().min(8).max(128).regex(/[^\p{L}\p{N}\s]/u),
  display_name: z.string().trim().min(1).max(100),
  company_name: z.string().trim().min(1).max(200),
  agree_terms: z.literal(true), agree_privacy: z.literal(true), agree_dpa: z.literal(true), agree_marketing: z.boolean(),
}).strict();

export function useRegisterMasterForm() {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [emailId, setEmailId] = useState('');
  const [emailDomain, setEmailDomain] = useState('@gmail.com');
  const [customDomain, setCustomDomain] = useState('');
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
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
    inFlight.current = true; setLoading(true); setError(null);
    try {
      // 확인 뒤 이름·동의를 재사용할 수 있게 탭에만 보관한다. 비밀번호는 보관하지 않는다.
      const { password: _password, ...draft } = parsed.data;
      sessionStorage.setItem('w4:onboarding', JSON.stringify({ kind: 'company', ...draft }));
      await signUp(parsed.data.email, parsed.data.password, lang);
      setPassword('');
      toast.success(t('auth.checkEmail'));
      router.push(`/${lang}/verify-email`);
    } catch { setError(t('auth.signupError')); }
    finally { inFlight.current = false; setLoading(false); }
  }
  function handleOpenPolicyModal(type: PolicyType) { setModalType(type); setIsModalOpen(true); }
  return {
    name, setName, companyName, setCompanyName, emailId, setEmailId, emailDomain, setEmailDomain,
    customDomain, setCustomDomain, isDomainDropdownOpen, setIsDomainDropdownOpen, password, setPassword,
    loading, error, agreeTerms, setAgreeTerms, agreePrivacy, setAgreePrivacy, agreeDpa, setAgreeDpa, agreeMarketing, setAgreeMarketing,
    isModalOpen, setIsModalOpen, modalType, handleRegister, handleOpenPolicyModal,
  };
}
