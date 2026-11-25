"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { getRouteLocale } from '@/utils/locale';
import LicenseCodeInput from '@/components/local/LicenseCodeInput';
import { v2Fetch, V2Error } from '@/lib/v2/client';

const consent = {
  agree_terms: z.literal(true), agree_privacy: z.literal(true), agree_marketing: z.boolean(),
  license_code: z.string().trim().min(4).max(64).optional(),
};
const companySchema = z.object({ ...consent, agree_dpa: z.literal(true),
  display_name: z.string().trim().min(1).max(100), company_name: z.string().trim().min(1).max(200) }).strict();
const joinSchema = z.object({ ...consent, display_name: z.string().trim().min(1).max(100),
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), company_code: z.string().trim().min(1).max(100).optional() }).strict();
const resultSchema = z.object({ ok: z.literal(true), company_id: z.uuid(), member_id: z.uuid(), membership_id: z.uuid() }).strict();
const draftSchema = z.discriminatedUnion('kind', [
  companySchema.extend({ kind: z.literal('company'), email: z.email() }),
  joinSchema.extend({ kind: z.literal('join'), email: z.email() }),
]);
const inputClass = 'w-full rounded border p-3 text-base bg-transparent focus-visible:ring-2';

export default function JoinCompanyContent() {
  const { currentUser } = useAuth();
  return <JoinCompanyForm key={currentUser?.id ?? 'anonymous'} />;
}

function JoinCompanyForm() {
  const { currentUser, me, reloadProfile, selectCompany } = useAuth();
  const { t, lang } = useLanguage();
  const routeLang = getRouteLocale(lang);
  const router = useRouter();
  const [kind, setKind] = useState<'company' | 'join'>('join');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [token, setToken] = useState('');
  const [company_code, setCompanyCode] = useState('');
  const [licenseCode, setLicenseCode] = useState('');
  const localMode = isLocalInstallMode();
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [dpa, setDpa] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'input' | 'pending' | 'request' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedCompany, setCompletedCompany] = useState<string | null>(null);
  const active = useRef(false);
  const work = useRef<{ signature: string; key: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    try {
      const draft = draftSchema.safeParse(JSON.parse(sessionStorage.getItem('w4:onboarding') ?? 'null'));
      if (draft.success && draft.data.email.toLowerCase() === currentUser.email?.toLowerCase()) {
        const value = draft.data;
        setKind(value.kind); setName(value.display_name); setTerms(value.agree_terms);
        setPrivacy(value.agree_privacy); setMarketing(value.agree_marketing);
        if (value.kind === 'company') { setCompanyName(value.company_name); setDpa(value.agree_dpa); }
        else { setToken(value.token); setCompanyCode(value.company_code ?? ''); }
      }
    } catch { /* 보관함을 쓸 수 없어도 직접 입력해 재개한다. */ }
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    if (fragment.getAll('invite').length === 1 && /^[A-Za-z0-9_-]{43}$/.test(fragment.get('invite')!)) {
      setKind('join'); setToken(fragment.get('invite')!);
    }
    window.history.replaceState(null, '', window.location.pathname);
  }, [currentUser?.id, currentUser?.email]);

  useEffect(() => {
    if (!completedCompany || !me?.companies.some(company => company.id === completedCompany)) return;
    setCompletedCompany(null);
    void selectCompany(completedCompany).then(() => {
      if (!mounted.current) return;
      router.replace(`/${routeLang}/dashboard`);
    }).catch(() => { if (mounted.current) { setError('request'); setBusy(false); active.current = false; } });
  }, [completedCompany, me?.companies, selectCompany, routeLang, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (active.current || !currentUser?.emailVerified) return;
    const trimmedLicense = licenseCode.trim();
    const needsLicense = localMode && kind === 'company';
    if (needsLicense && trimmedLicense.length < 4) { setError('input'); setErrorMessage(null); return; }
    const common = {
      display_name: name, agree_terms: terms, agree_privacy: privacy, agree_marketing: marketing,
      ...(needsLicense ? { license_code: trimmedLicense } : {}),
    };
    const parsed = kind === 'company'
      ? companySchema.safeParse({ ...common, company_name: companyName, agree_dpa: dpa })
      : joinSchema.safeParse({ ...common, token, ...(company_code.trim() ? { company_code } : {}) });
    if (!parsed.success) {
      setError('input'); setErrorMessage(null); form.current?.querySelector<HTMLElement>('input:invalid, input')?.focus(); return;
    }
    const signature = JSON.stringify({ actor: currentUser.id, kind, ...parsed.data });
    if (work.current?.signature !== signature) work.current = { signature, key: crypto.randomUUID() };
    active.current = true; setBusy(true); setError(null); setErrorMessage(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      // 작업 키도 탭에 남겨 응답 유실·새로고침 뒤 같은 입력을 그대로 재시도한다.
      const storageKey = `w4:onboarding-key:${currentUser.id}`;
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
        if (saved?.signature === signature && z.uuid().safeParse(saved.key).success) work.current.key = saved.key;
        sessionStorage.setItem(storageKey, JSON.stringify(work.current));
        sessionStorage.setItem('w4:onboarding', JSON.stringify({ kind, email: currentUser.email, ...parsed.data }));
      } catch { /* 현재 마운트의 작업 키는 유지한다. */ }
      const result = resultSchema.parse(await v2Fetch(`/api/v2/onboarding/${kind}`, {
        method: 'POST', body: JSON.stringify(parsed.data), signal: controller.signal,
        headers: { 'Idempotency-Key': work.current.key },
      }));
      controller.signal.throwIfAborted();
      await reloadProfile();
      controller.signal.throwIfAborted();
      setCompletedCompany(result.company_id);
      try { sessionStorage.removeItem('w4:onboarding'); sessionStorage.removeItem(storageKey); } catch { /* 서버 결과 유지 */ }
    } catch (failure) {
      if (!mounted.current) return;
      const code = failure && typeof failure === 'object' && 'code' in failure ? failure.code : null;
      const msg = failure instanceof V2Error && /[가-힣]/.test(failure.message) ? failure.message : null;
      setError(code === 'ONBOARDING_POLICY_PENDING' ? 'pending' : 'request');
      setErrorMessage(msg);
      setBusy(false); active.current = false;
    }
  }
  return <main className="min-h-screen grid place-items-center p-4 break-keep bg-neutral-50 dark:bg-neutral-950">
    <section className="w-full max-w-md space-y-4 rounded-2xl border p-6 bg-white dark:bg-neutral-900">
      <h1 className="text-2xl font-bold text-balance">{t('auth.onboardingTitle')}</h1>
      {!currentUser?.emailVerified ? <>
        <p role="status">{t('auth.emailUnverified')}</p>
        <Link href={`/${routeLang}/verify-email`} className="block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('auth.checkEmail')}</Link>
      </> : <form ref={form} onSubmit={submit} aria-describedby={error ? 'onboarding-error' : undefined} className="space-y-4">
        <label htmlFor="onboarding-kind" className="block">{t('auth.onboardingKind')}</label>
        <select id="onboarding-kind" name="kind" value={kind} disabled={busy}
          onChange={event => setKind(event.target.value as 'company' | 'join')}
          className={`${inputClass} bg-white text-neutral-900 dark:bg-neutral-900 dark:text-white`}>
          <option value="join">{t('auth.acceptInvite')}</option>
          <option value="company">{t('auth.createCompany')}</option>
        </select>
        <label htmlFor="onboarding-name" className="block">{t('이름 (사내 표출용)')}</label>
        <input id="onboarding-name" name="name" autoComplete="name" required maxLength={100} value={name}
          disabled={busy} onChange={event => setName(event.target.value)} className={inputClass} />
        {kind === 'company' ? <>
          <label htmlFor="onboarding-company" className="block">{t('회사명 (또는 상호명)')}</label>
          <input id="onboarding-company" name="organization" autoComplete="organization" required maxLength={200}
            value={companyName} disabled={busy} onChange={event => setCompanyName(event.target.value)} className={inputClass} />
        </> : <>
          <label htmlFor="onboarding-token" className="block">{t('auth.inviteToken')}</label>
          <input id="onboarding-token" name="invite_token" type="password" autoComplete="off" spellCheck={false}
            required minLength={43} maxLength={43} value={token} disabled={busy}
            onChange={event => setToken(event.target.value)} className={inputClass} />
          <label htmlFor="onboarding-code" className="block">{t('auth.optionalCompanyCode')}</label>
          <input id="onboarding-code" name="company_code" autoComplete="off" spellCheck={false} maxLength={100}
            value={company_code} disabled={busy} onChange={event => setCompanyCode(event.target.value)} className={inputClass} />
        </>}
        {localMode && kind === 'company' && <>
          <label htmlFor="onboarding-license-code" className="block">{t('local.modal.codeLabel')}</label>
          <LicenseCodeInput id="onboarding-license-code" name="license_code" value={licenseCode} onChange={setLicenseCode} disabled={busy} required />
        </>}
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" required checked={terms} disabled={busy}
          onChange={event => setTerms(event.target.checked)} />{t('이용약관 동의 (필수)')}</label>
        <Link href={`/${routeLang}/terms`} className="inline-block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('이용약관')}</Link>
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" required checked={privacy} disabled={busy}
          onChange={event => setPrivacy(event.target.checked)} />{t('개인정보 처리방침 동의 (필수)')}</label>
        <Link href={`/${routeLang}/privacy`} className="inline-block p-3 text-blue-600 hover:underline focus-visible:ring-2">{t('개인정보 처리방침')}</Link>
        {kind === 'company' && <label className="flex items-center gap-3 min-h-11"><input type="checkbox" required checked={dpa}
          disabled={busy} onChange={event => setDpa(event.target.checked)} />{t('auth.dpaConsent')}</label>}
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={marketing} disabled={busy}
          onChange={event => setMarketing(event.target.checked)} />{t('마케팅 정보 수신 동의 (선택)')}</label>
        {error && <p id="onboarding-error" role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage ?? (error === 'input' ? t('auth.signupInvalid')
          : error === 'pending' ? t('auth.companyPolicyPending') : t('auth.onboardingError'))}</p>}
        <button type="submit" disabled={busy} className="w-full rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">
          {busy ? t('auth.loading') : kind === 'company' ? t('auth.createCompany') : t('auth.acceptInvite')}
        </button>
      </form>}
    </section>
  </main>;
}
