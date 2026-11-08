"use client";

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { z } from 'zod';
import type { PolicyType } from '@/components/PolicyModal';
import { useLanguage } from '@/contexts/LanguageContext';
import { signUp } from '@/lib/v2/auth';

const staffSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), display_name: z.string().trim().min(1).max(100),
  email: z.email().max(254), password: z.string().min(8).max(128).regex(/[^\p{L}\p{N}\s]/u),
  company_code: z.string().trim().min(1).max(100).optional(),
  agree_terms: z.literal(true), agree_privacy: z.literal(true), agree_marketing: z.boolean(),
}).strict();

export function useRegisterStaffForm() {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [name, setName] = useState('');
  const [emailId, setEmailId] = useState('');
  const [emailDomain, setEmailDomain] = useState('@gmail.com');
  const [customDomain, setCustomDomain] = useState('');
  const [isDomainDropdownOpen, setIsDomainDropdownOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [company_code, setCompanyCode] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreeMarketing, setAgreeMarketing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<PolicyType>('terms');

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (params.getAll('invite').length === 1 && /^[A-Za-z0-9_-]{43}$/.test(params.get('invite')!)) setInviteCode(params.get('invite')!);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);

  async function handleRegister(event: React.FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    const parsed = staffSchema.safeParse({ token: inviteCode, display_name: name,
      email: `${emailId.trim()}${emailDomain === 'direct' ? `@${customDomain.trim()}` : emailDomain}`, password,
      ...(company_code.trim() ? { company_code: company_code.trim() } : {}),
      agree_terms: agreeTerms, agree_privacy: agreePrivacy, agree_marketing: agreeMarketing,
    });
    if (!parsed.success) { setError(t('auth.inviteRequired')); return; }
    inFlight.current = true; setLoading(true); setError(null);
    try {
      const { password: _password, ...draft } = parsed.data;
      sessionStorage.setItem('w4:onboarding', JSON.stringify({ kind: 'join', ...draft }));
      await signUp(parsed.data.email, parsed.data.password, lang);
      setPassword('');
      toast.success(t('auth.checkEmail'));
      router.push(`/${lang}/verify-email`);
    } catch { setError(t('auth.signupError')); }
    finally { inFlight.current = false; setLoading(false); }
  }
  function handleOpenPolicyModal(type: PolicyType) { setModalType(type); setIsModalOpen(true); }
  return {
    name, setName, emailId, setEmailId, emailDomain, setEmailDomain, customDomain, setCustomDomain,
    isDomainDropdownOpen, setIsDomainDropdownOpen, password, setPassword, company_code, setCompanyCode,
    inviteCode, setInviteCode, loading, error, agreeTerms, setAgreeTerms, agreePrivacy, setAgreePrivacy,
    agreeMarketing, setAgreeMarketing, isModalOpen, setIsModalOpen, modalType, handleRegister, handleOpenPolicyModal,
  };
}
